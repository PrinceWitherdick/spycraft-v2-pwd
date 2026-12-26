import { appendControls, flagState, postCard, postNote, renderCard, toneLine } from "../chat/cards.js";
import { cardState } from "../chat/check-card.js";
import { postDamageCard } from "../chat/damage-card.js";
import { postTaskCard, registerTaskKind } from "../chat/task-card.js";
import { wholeNumber } from "../rules/modifiers.js";
import { GEAR_TYPES } from "../config.js";
import { money, signed, t, unitText, warn } from "../i18n.js";
import { cardOutcome } from "../rules/check-card.js";
import { attackDefense, attackKind } from "../rules/combat.js";
import {
	ERROR_TRIGGERS,
	EVENT_DICE_LIMIT,
	EVENT_KEYS,
	EXPOSURE_TRIGGERS,
	FURY_KINDS,
	GC_EVENTS,
	HAZARDS,
	HAZARD_KINDS,
	NATURES_FURY,
	REVIEW_CALIBER_FLOOR,
	assassinTier,
	bystanders,
	errorMatches,
	eventCost,
	eventTask,
	exposureReaches,
	exposureTotal,
	furyIntensity,
	furyOutcome,
	furyWorsenChoices,
	hazardContagions,
	hazardMax,
	responsibility,
	reviewAccomplishment,
	reviewCaliber,
	reviewProgress,
	rivalApproach,
	eventCast,
	shoddyItem,
	surprise,
	thief,
	undesiredExposure,
	wantedIncident,
	blastTrigger,
	gearHomeTrigger,
	loggedRecently,
	springPrice,
	thiefTrigger,
	wantedWave,
	TORNADO,
	furyAsksFall,
	furyClock,
	furyClockDue,
	furyWeather,
	pushedBy,
	quakeAdds,
	responsibilityLeaves,
	responsibilityUntil,
	WIND_DIRECTIONS,
	rolledWindDirection,
	runawayHits,
	volcanicBomb
} from "../rules/events.js";
import { collisionDamage } from "../rules/collisions.js";
import { SIZE_ORDER } from "../rules/gear-codes.js";
import { accomplishmentDc, accomplishmentOf, accomplishmentWhen, pushLimit, standingKey, standingValue } from "../rules/mission.js";
import { MISSION_SOURCES } from "../rules/gear.js";
import { upgradeEffects } from "../rules/gear-rules.js";
import { wantedWeaponChange } from "../rules/resource-picks.js";
import { UNMARKED_FLAG } from "./resource-picks.js";
import { gradeBonus } from "../rules/npc-tables.js";
import { caliberNumeral } from "../rules/wealth.js";
import { SETTINGS, getSetting, setSetting } from "../settings.js";
import { SYSTEM_ID } from "../system-id.js";
import { ANSWER_TIMEOUT, askAnswerer, askOrRun, serialQueue } from "../queries.js";
import { activeAgents, missionThreatLevel, playerAgents, spendGcDice } from "./action-dice.js";
import { pickPoint, placeBlast, tokenCenter } from "./area.js";
import { activeCampaign, currentMission, currentReview, inIntelPhase } from "./campaign.js";
import { askNumber, chooseOption, confirm, formDialog, registerCheckSituation } from "./check.js";
import { missionEpoch, sceneEpoch, tierOf } from "./check-results.js";
import { addStatus, addStatusWithAdds } from "./conditions.js";
import { BRIBE_FLAG } from "./contacts.js";
import { applyDamage, onHitLanded } from "./damage.js";
import { changeStanding, standingAmount } from "./gear.js";
import { contagionName, exposeTo } from "./hazards.js";
import { MISSION_END_ORDER, MISSION_START_ORDER, SCENE_END_ORDER, registerMissionEnd, registerMissionStart, registerSceneEnd } from "./mission-steps.js";
import { rollSave } from "./save.js";
import { onRoundStart } from "./initiative.js";
import { actorToken, onClockTick, rederiveActors } from "./scene.js";
import { windOf, windyScenes } from "./weather.js";
import { HAZARD_AGAINST } from "../rules/known-boxes.js";
import { deletionUpdate } from "../foundry-compat.js";

/**
 * GC events in play (p401–406): Game Control's Event button picks one,
 * works out its cost from the dice and whether a trigger has happened (the
 * system spots the ones it can), spends the GC's dice and posts a card to
 * the GC with what it brings. Events the system can carry out do so: a
 * shoddy item's error range, a review's Caliber and Accomplishment penalty,
 * an explosion's blast, random fire's attack, a contagion, Nature's Fury on
 * the selected characters, and the Complex Tasks of a mistaken identity or
 * undesired attention.
 */

/** Flag holding an event card's state. */
const FLAG = "gcEvent";

/** Flag on a note that offers the GC an event another rule brought, free (p401): {event, target}. */
const PROMPT_FLAG = "eventPrompt";

/** Actor flag holding the errors a character suffered this mission and the last, for events' triggers. */
const ERRORS_FLAG = "missionErrors";

/** The window icon of the event dialogs. */
const ICON = "fa-solid fa-bolt-lightning";

/** @param {ChatMessage|undefined} message @returns {object|null} */
export const eventState = (message) => flagState(message, FLAG);

/** @returns {number} The mission's Threat Level. */
const threatLevel = () => missionThreatLevel(activeAgents()).value;

/* -------------------------------------------- */
/*  Errors, for triggers                          */
/* -------------------------------------------- */

/**
 * The errors a character suffered this mission (and the last), as their
 * check cards recorded them.
 * @param {Actor} actor
 * @returns {{skill: string|null, check: string|null, item: string|null, ranged: boolean, knowledge: boolean, mission: number, scene: number}[]}
 */
const missionErrors = (actor) => actor?.flags?.[SYSTEM_ID]?.[ERRORS_FLAG] ?? [];

/**
 * Record an error a character's check card shows, for the events it triggers
 * (p401–405): the check, the item it was made with, whether it was a ranged
 * attack or a Knowledge check, and when. Active GC's client.
 * @param {ChatMessage} message
 */
async function recordError(message) {
	if (game.user !== game.users.activeGM) return;
	const state = cardState(message);
	if (!state?.actor || state.save || state.initiative) return;
	const actor = fromUuidSync(state.actor);
	if (actor?.type !== "agent") return;
	let outcome;
	try {
		outcome = cardOutcome(state);
	} catch {
		return;
	}
	if (!outcome.error) return;
	const mission = missionEpoch();
	const attack = state.attack;
	const weapon = attack?.weapon?.id ? actor.items.get(attack.weapon.id) : null;
	const entry = {
		skill: state.skill ?? null,
		check: state.check ?? null,
		item: weapon?.id ?? state.kitItem ?? null,
		// A last grenade is gone once it's thrown; the card keeps its category.
		ranged: Boolean(attack) && !["unarmed", "melee"].includes(attackKind(weapon?.system.category ?? attack.weapon?.category ?? "unarmed")),
		knowledge: Boolean(state.knowledge),
		mission,
		scene: sceneEpoch()
	};
	// Only this mission's and the last are kept: no trigger looks further back.
	const kept = missionErrors(actor).filter((error) => Number(error.mission) >= Number(mission) - 1);
	await actor.setFlag(SYSTEM_ID, ERRORS_FLAG, [...kept, entry]);
}

/* -------------------------------------------- */
/*  Triggers                                     */
/* -------------------------------------------- */

/**
 * The last mission the log holds, if any.
 * @returns {object|null}
 */
const lastMission = () => (getSetting(SETTINGS.missionLog) ?? []).at(-1) ?? null;

/** @returns {{scene: number, mission: number}} Now, as the event log counts it. */
const nowEpochs = () => ({ scene: sceneEpoch(), mission: missionEpoch() });

/**
 * Note something an event's trigger reads later (p405–406; M125): a big blast, an opponent escaping, a prize gained
 * outside the Intel Phase (M137). Each entry keeps
 * the scene and mission it happened in, the last 20 of each kind. The active GC's client; others are ignored.
 * @param {"blasts"|"escapes"|"prizes"} kind
 * @param {object} data
 */
export async function logEvent(kind, data) {
	if (!game.user.isActiveGM) return;
	const entry = { ...data, ...nowEpochs() };
	await changeEventLog((log) => ({ ...log, [kind]: [...(log[kind] ?? []).slice(-19), entry] }));
}

/** The event log's writes on this client, each after the one before. */
const eventLogWrites = serialQueue();

/**
 * Change the event log, one change at a time on this client: each reads the log the one before it wrote, so changes
 * made together (several prizes arriving in one batch, a blast as they do) all keep.
 * @param {(log: object) => object|null} change The log as it should be, or null to leave it.
 * @returns {Promise<object|null>} What was written.
 */
function changeEventLog(change) {
	return eventLogWrites(async () => {
		const next = change(getSetting(SETTINGS.eventLog) ?? {});
		if (next) await setSetting(SETTINGS.eventLog, next);
		return next;
	});
}

/**
 * Keep what a mission's team brought home against its gear picks (p406; M125), for the next Under Review.
 * @param {{picked: number, home: number}} gear
 */
export async function logGear(gear) {
	if (!game.user.isGM) return;
	const mission = missionEpoch();
	await changeEventLog((log) => ({ ...log, gear: { ...gear, mission } }));
}

/**
 * End Mission logs what the team brings home (p406; M125): the gear picks its agents spent, and the mission items with
 * a pick of their own still intact. An item given away or lost off the sheet leaves both counts, so only destroyed gear
 * shows as left behind; the GC ticks the trigger for the rest.
 * @param {{agents: Actor[]}} context
 */
async function logGearHome({ agents }) {
	const picked = agents.reduce((sum, actor) => sum + (Number(actor.system.loadout?.picks?.total?.spent) || 0), 0);
	const home = agents.reduce((sum, actor) => sum + actor.items.filter((item) => MISSION_SOURCES.includes(item.system?.pick?.source)
		&& !item.system.includedWith && item.system.condition !== "destroyed").length, 0);
	await logGear({ picked, home });
}


/**
 * Whether one of an event's triggers has happened, as far as the system can
 * tell (p401–406). The GC may tick the box anyway for what it can't see:
 * someone let an opponent escape, the team committed a felony and so on.
 * @param {string} event
 * @param {object} context
 * @param {Actor|null} [context.target] The character the event is aimed at.
 * @param {Item|null} [context.item]    A Shoddy Item's item.
 * @returns {string} Why it's triggered, or "" when nothing shows it.
 */
export function detectTrigger(event, { target = null, item = null } = {}) {
	const mission = missionEpoch();
	const scene = sceneEpoch();
	const agents = playerAgents();
	const errorsOf = (actor) => missionErrors(actor).filter((error) => error.mission === mission);
	const ledger = currentMission();
	switch (event) {
		case "endangeredBystanders": {
			const objectives = ledger.objectives;
			return objectives.length && objectives.every((objective) => objective.done) ? t("spycraft.events.triggers.allObjectives") : "";
		}
		case "hazard": {
			const found = agents.find((actor) => errorsOf(actor).some((error) => error.scene === scene && (error.ranged || error.knowledge)));
			return found ? t("spycraft.events.triggers.hazardError", { name: found.name }) : "";
		}
		case "markedForDeath":
		case "mistakenIdentity": {
			const found = target && errorsOf(target).some((error) => errorMatches(error, ERROR_TRIGGERS[event]));
			return found ? t(`spycraft.events.triggers.${event}`, { name: target.name }) : "";
		}
		case "shoddyItem": {
			const owner = item?.parent;
			const found = owner && errorsOf(owner).some((error) => error.item === item.id);
			return found ? t("spycraft.events.triggers.shoddyItem", { item: item.name }) : "";
		}
		case "rivalApproach": {
			const last = lastMission();
			const hurt = (last?.agents ?? []).find((entry) => exposureReaches(exposureTotal(entry.exposure), EXPOSURE_TRIGGERS.rivalApproach, activeCampaign().money));
			if (hurt) return t("spycraft.events.triggers.rivalExposure", { name: hurt.name });
			const erred = (last?.agents ?? []).find((entry) => entry.accomplishment === "error");
			return erred ? t("spycraft.events.triggers.rivalAccomplishment", { name: erred.name }) : "";
		}
		case "underReview": {
			const last = lastMission();
			const charges = (last?.agents ?? []).flatMap((entry) => entry.exposure ?? []);
			if (exposureReaches(exposureTotal(charges), EXPOSURE_TRIGGERS.underReview, activeCampaign().money)) return t("spycraft.events.triggers.reviewExposure");
			// Last mission the team ignored an objective, or brought home no more than half its gear picks (p406; M125).
			if ((last?.ignored ?? 0) > 0) return t("spycraft.events.triggers.reviewIgnored", { count: last.ignored });
			const gear = getSetting(SETTINGS.eventLog)?.gear;
			return gearHomeTrigger(gear) ? t("spycraft.events.triggers.reviewGear", { home: gear.home, picked: gear.picked }) : "";
		}
		case "undesiredAttention": {
			const charges = Object.values(ledger.agents ?? {}).flatMap((own) => own.exposure ?? []);
			const limit = EXPOSURE_TRIGGERS.undesiredAttention;
			if (exposureReaches(exposureTotal(charges, limit.groups), limit, activeCampaign().money)) return t("spycraft.events.triggers.attentionExposure");
			// A public explosion of 20 damage or more this mission (p406; M125, M137); whether it was in public is the GC's.
			return blastTrigger(getSetting(SETTINGS.eventLog)?.blasts, nowEpochs()) ? t("spycraft.events.triggers.attentionBlast") : "";
		}
		// Outside the Intel Phase, last mission or this one, the team gained a Caliber III+ item or one worth over $50,000
		// (p405; M125, M137).
		case "thief": {
			const prize = thiefTrigger(getSetting(SETTINGS.eventLog)?.prizes, nowEpochs());
			return prize ? t("spycraft.events.triggers.thief", { item: prize.name }) : "";
		}
		// An opponent escaped this scene or the last (p405; M125).
		case "surpriseChase":
		case "surpriseCombat":
			return loggedRecently(getSetting(SETTINGS.eventLog)?.escapes, nowEpochs(), 1) ? t("spycraft.events.triggers.escaped") : "";
		default:
			return "";
	}
}

/* -------------------------------------------- */
/*  Prompting an event                           */
/* -------------------------------------------- */

/**
 * Pick an event, then its details, and bring it about (p401). GM only.
 * @param {string} [preset] An event key to skip the first choice.
 * @param {object} [options]
 * @param {Actor} [options.target] The character it's aimed at.
 * @param {boolean} [options.prompted=false] Brought about by another rule, such as liquidation's roll (p442): free.
 * @param {number|null} [options.budget=null] Dice set aside for it, such as a Nemesis' surprise dice (p60): it spends
 *   no more than these, and nothing from the GC's pool.
 * @returns {Promise<ChatMessage|null>}
 */
export async function promptEvent(preset, { target = null, prompted = false, budget = null } = {}) {
	if (!game.user.isGM) return null;
	const event = preset ?? (await chooseOption({
		title: t("spycraft.events.title"),
		label: t("spycraft.events.which"),
		options: EVENT_KEYS.map((key) => ({ value: key, label: t(`spycraft.events.names.${key}`) })),
		hint: t("spycraft.events.whichHint")
	}));
	if (!event || !GC_EVENTS[event]) return null;
	const agents = playerAgents();
	const selected = target ?? canvas.tokens?.controlled.find((token) => token.actor?.type === "agent")?.actor ?? agents[0] ?? null;
	const items = event === "shoddyItem" ? agents.map((actor) => ({
		label: actor.name,
		options: actor.items.filter((item) => GEAR_TYPES.includes(item.type)).map((item) => ({
			value: `${actor.id}.${item.id}`, label: item.system.shoddy ? `${item.name} (${t("spycraft.events.shoddyNow", { dice: item.system.shoddy })})` : item.name
		}))
	})).filter((group) => group.options.length) : [];
	const firstItem = items[0]?.options[0]?.value ?? "";
	const [itemActor, itemId] = firstItem.split(".");
	const trigger = detectTrigger(event, { target: selected, item: game.actors.get(itemActor)?.items.get(itemId) ?? null });
	const rule = GC_EVENTS[event];
	if (rule.when === "intel" && !inIntelPhase()) return warn("spycraft.events.intelOnly");
	const form = await formDialog("gc-event", {
		event,
		[event]: true,
		hint: t(`spycraft.events.hints.${event}`, { page: rule.page }),
		dice: 1,
		// A hazard's dice run past the limit for a contagion (Table 7.2 *); the form says which hazard.
		diceMax: Math.min(event === "hazard" ? Math.max(...HAZARD_KINDS.map(hazardMax)) : EVENT_DICE_LIMIT, budget ?? Infinity),
		budget: budget == null ? "" : t("spycraft.events.budget", { dice: budget }),
		triggers: rule.triggers ? t(`spycraft.events.triggerText.${event}`) : "",
		trigger,
		prompted,
		agentOptions: agents.map((actor) => ({ value: actor.id, label: actor.name })),
		agent: selected?.id ?? "",
		itemGroups: items,
		// The team's weapons that change a Wanted event's cost: unmarked ones, and those converted to full auto (p285, p319; M146).
		wantedWeapons: event === "wanted" ? wantedWeaponGroups(agents) : [],
		hazardOptions: HAZARD_KINDS.map((key) => ({ value: key, label: t(`spycraft.events.hazards.${key}`) })),
		// A runaway vehicle's Size, for its collision damage (Table 5.6, p337; M144).
		vehicleSizeOptions: SIZE_ORDER.filter((size) => !["N", "F", "D"].includes(size)).map((size) => ({ value: size, label: t(`spycraft.sizes.${size}`) })),
		runawaySize: RUNAWAY_SIZE,
		runawayMph: RUNAWAY_MPH,
		furyGroups: FURY_KINDS.map((kind) => ({
			label: t(`spycraft.events.fury.${kind}.name`),
			options: NATURES_FURY[kind].filter((entry) => entry.dice).map((entry) => ({
				value: `${kind}.${entry.key}`, label: `${t(`spycraft.events.fury.${kind}.${entry.key}.name`)} (${t("spycraft.events.diceCount", { count: entry.dice })})`
			}))
		})),
		review: currentReview().dice ? t("spycraft.events.alreadyReviewed", { dice: currentReview().dice }) : ""
	}, t(`spycraft.events.names.${event}`), { label: t("spycraft.events.bring"), icon: ICON, okIcon: ICON, width: 480 });
	if (!form) return null;
	// Dice set aside for the event pay for it, not the GC's pool.
	return bringEvent(event, budget == null ? form : { ...form, prompted: true }, { budget });
}

/**
 * What a weapon makes a Wanted event cost (p285, p319; M146): unmarked by an Unmarked Weapon pick, or with upgrades whose
 * `wantedDiscount` takes dice off (a full auto adjustment).
 * @param {Item} weapon
 * @returns {{unmarked: boolean, discount: number, change: number}}
 */
function wantedWeaponOf(weapon) {
	const unmarked = Boolean(weapon.getFlag(SYSTEM_ID, UNMARKED_FLAG));
	const discount = Math.max(0, Number(upgradeEffects(weapon.system.installedUpgrades ?? [], { caliber: weapon.system.caliber }).wantedDiscount) || 0);
	return { unmarked, discount, change: wantedWeaponChange({ unmarked, discount }) };
}

/**
 * The team's weapons that change a Wanted event's cost, by agent, for the event's form (p285, p319; M146).
 * @param {Actor[]} agents
 * @returns {{label: string, options: {value: string, label: string}[]}[]}
 */
function wantedWeaponGroups(agents) {
	return agents.map((actor) => ({
		label: actor.name,
		options: actor.items.filter((item) => item.type === "weapon").map((weapon) => ({ weapon, ...wantedWeaponOf(weapon) }))
			.filter((entry) => entry.change).map((entry) => ({
				value: `${actor.id}.${entry.weapon.id}`,
				label: t(entry.change < 0 ? "spycraft.events.fields.wantedCheaper" : "spycraft.events.fields.wantedDearer", { weapon: entry.weapon.name, dice: Math.abs(entry.change) })
			}))
	})).filter((group) => group.options.length);
}

/**
 * The weapon a Wanted event's form names, as "actorId.itemId", with what it does to the cost.
 * @param {string} [value]
 * @returns {{weapon: Item, change: number}|null}
 */
function wantedWeaponNamed(value) {
	const [actorId, itemId] = String(value ?? "").split(".");
	const weapon = itemId ? game.actors.get(actorId)?.items.get(itemId) : null;
	return weapon?.type === "weapon" ? { weapon, change: wantedWeaponOf(weapon).change } : null;
}

/**
 * The dice an event's form spends, before any trigger takes 1 off.
 * @param {string} event
 * @param {object} form
 * @returns {number}
 */
function formDice(event, form) {
	switch (event) {
		case "endangeredBystanders": return wholeNumber(form.dice) + wholeNumber(form.lower);
		case "responsibility": return wholeNumber(form.scenes) + wholeNumber(form.hunters);
		case "surpriseChase":
		case "surpriseCombat": return wholeNumber(form.dice, { min: 1 }) + wholeNumber(form.raise);
		case "thief": return wholeNumber(form.tierDice) + wholeNumber(form.itemDice) + wholeNumber(form.caliberDice);
		case "naturesFury": {
			const [kind, key] = String(form.fury ?? "").split(".");
			return furyIntensity(kind, key)?.dice ?? 0;
		}
		default: return wholeNumber(form.dice);
	}
}

/**
 * Bring about an event the form describes: check its limits, spend its cost,
 * do what it does and post its card.
 * @param {string} event
 * @param {object} form
 * @param {object} [options]
 * @param {number|null} [options.budget=null] The most dice set aside for it (promptEvent).
 * @returns {Promise<ChatMessage|null>}
 */
export async function bringEvent(event, form, { budget = null } = {}) {
	if (!game.user.isGM) return null;
	// Under Review comes only in the Intel Phase (p406).
	if (GC_EVENTS[event]?.when === "intel" && !inIntelPhase()) return warn("spycraft.events.intelOnly");
	const dice = formDice(event, form);
	const limit = Math.min(event === "hazard" ? hazardMax(form.hazard) : EVENT_DICE_LIMIT, budget ?? Infinity);
	if (dice > limit) return warn("spycraft.events.tooManyDice", { max: limit });
	if (dice < 1) return warn("spycraft.events.tooFewDice", { min: 1 });
	const target = game.actors.get(form.agent) ?? null;
	if (event === "underReview" && currentReview().dice) return warn("spycraft.events.alreadyReviewed", { dice: currentReview().dice });
	// A weapon the GC names for a Wanted event: unmarked, 1 die more; converted to full auto and known to the police, 1 less
	// (p285, p319; M146).
	const named = event === "wanted" ? wantedWeaponNamed(form.weapon) : null;
	const cost = eventCost(dice, { triggered: Boolean(form.triggered), prompted: Boolean(form.prompted), adjust: named?.change ?? 0 });
	if (cost && !(await spendGcDice(cost))) return null;
	const state = { event, dice, cost, target: target?.uuid ?? null, lines: [], controls: [], rolls: [] };
	await EFFECTS[event](state, form, target);
	if (named?.change && !form.prompted) {
		state.lines.push(toneLine(t(named.change < 0 ? "spycraft.events.lines.wantedCheaper" : "spycraft.events.lines.wantedDearer", {
			weapon: named.weapon.name, dice: Math.abs(named.change)
		})));
	}
	// The NPCs the event brings, for the GC's Bring them in (p401–406; M125).
	state.castInput = castInput(event, form, state);
	state.cast = eventCast(event, state.castInput);
	if (state.cast.length) state.controls.push("bringCast");
	return postEventCard(state);
}

/**
 * What an event's form chose that its cast reads (p401–406; M125).
 * @param {string} event
 * @param {object} form
 * @param {object} state
 * @returns {object}
 */
function castInput(event, form, state) {
	switch (event) {
		case "surpriseChase":
		case "surpriseCombat": return { dice: wholeNumber(form.dice, { min: 1 }), raise: wholeNumber(form.raise) };
		case "thief": return { tier: wholeNumber(form.tierDice) };
		case "responsibility": return { hunters: wholeNumber(form.hunters), scenes: wholeNumber(form.scenes) };
		case "endangeredBystanders": return { dice: wholeNumber(form.dice), lower: wholeNumber(form.lower), count: state.endangered };
		default: return { dice: state.dice };
	}
}

/**
 * Bring an event's NPCs onto the scene (p401–406; M125): each group made from its sample at its Tier, or a sample
 * the GC picks where the book names none, its tokens beside the event's target. A Surprise Combat asks whether the
 * team is armed, a Surprise Chase whether it drives. GM only.
 * @param {object} state The event card's.
 * @returns {Promise<Actor[]>}
 */
async function bringCast(state) {
	if (!game.user.isGM) return [];
	const target = state.target ? await fromUuid(state.target) : null;
	const ask = await castContext(state.event);
	if (!ask) return [];
	const cast = ask.changed ? eventCast(state.event, state.castInput ?? {}, ask.context) : state.cast ?? [];
	const { makeSampleNpc } = await import("./companions.js");
	const made = [];
	const lines = [];
	const rolls = [];
	let leaders = 1;
	for (const group of cast) {
		const npc = group.npc ?? await pickSample(group);
		if (!npc) continue;
		let count = Number.isFinite(group.count) ? group.count : 0;
		if (!Number.isFinite(group.count)) {
			for (let index = 0; index < (group.each ? leaders : 1); index++) {
				const roll = await new Roll(String(group.count)).evaluate();
				rolls.push(roll);
				count += group.cap != null ? Math.min(roll.total, group.cap) : roll.total;
			}
		}
		if (!group.each) leaders = count;
		// A Responsibility is the team's to keep, so it stands on their side, and its role marks it (p402; M144).
		const ward = group.role === "responsibility";
		const actor = await makeSampleNpc({
			npc, tier: group.tier, near: target, count, folder: CAST_FOLDER, flag: "events", flags: { eventCast: { event: state.event, role: group.role } },
			...(ward ? { disposition: CONST.TOKEN_DISPOSITIONS.FRIENDLY } : {})
		});
		if (!actor) continue;
		made.push(actor);
		// It lingers 1 scene a die (p402; M144).
		if (ward) {
			await logResponsibility(actor, state.castInput?.scenes ?? 1);
			lines.push(toneLine(t("spycraft.events.responsibility.lingers", { name: actor.name, scenes: Math.max(1, wholeNumber(state.castInput?.scenes)) })));
		}
		lines.push(toneLine(t("spycraft.events.cast.line", { count, name: actor.name, tier: caliberNumeral(group.tier) })));
		if (group.note) lines.push(toneLine(t(`spycraft.events.cast.notes.${group.note}`)));
	}
	if (lines.length) await postNote(null, lines.map((line) => line.text).join(" "), { mode: "gm", rolls });
	return made;
}

/** The world folder an event's NPCs go in (M125). */
const CAST_FOLDER = "Events";

/**
 * The GC's pick of a sample for a group the book names none for.
 * @param {{role: string, special?: boolean, tier: number}} group
 * @returns {Promise<string|null>} The sample's UUID.
 */
async function pickSample(group) {
	const { packEntries } = await import("../apps/pack-entries.js");
	const samples = (await packEntries("npcs", ["system.category"], ["npc"])).filter((entry) => (group.special ? entry.system.category === "special" : true));
	if (!samples.length) return null;
	return chooseOption({
		title: t(`spycraft.events.cast.roles.${group.role}`), label: t("spycraft.events.cast.sample", { tier: caliberNumeral(group.tier) }),
		options: samples.map((entry) => ({ value: entry.uuid, label: entry.name }))
	});
}

/**
 * Ask the GC what the cast depends on: whether the team is armed for a Surprise Combat, and whether it drives and how
 * many each vehicle seats for a Surprise Chase (p405).
 * @param {string} event
 * @returns {Promise<{changed: boolean, input?: object, context?: object}|null>}
 */
async function castContext(event) {
	if (!["surpriseCombat", "surpriseChase"].includes(event)) return { changed: false };
	const { askFields } = await import("./check.js");
	const fields = event === "surpriseCombat"
		? [{ name: "foes", label: t("spycraft.events.cast.foes"), value: "armed", options: ["armed", "master", "brawler"].map((value) => ({ value, label: t(`spycraft.events.cast.foeKinds.${value}`) })) }]
		: [{ name: "driving", label: t("spycraft.events.cast.driving"), value: "yes", options: ["yes", "no"].map((value) => ({ value, label: t(`spycraft.events.cast.yesNo.${value}`) })) },
			{ name: "seats", label: t("spycraft.events.cast.seats"), value: 4, min: 0 }];
	const form = await askFields({ title: t(`spycraft.events.names.${event}`), icon: "fa-solid fa-people-group", hint: t("spycraft.events.cast.hint"), fields, ok: t("spycraft.events.controls.bringCast") });
	if (!form) return null;
	return { changed: true, context: event === "surpriseCombat"
		? { armed: form.foes === "armed", style: form.foes === "brawler" ? "brawler" : "master" }
		: { driving: form.driving === "yes", seats: Number(form.seats) || 0 } };
}

/**
 * Post an event card to the GC, until the GC shows it to everyone.
 * @param {object} state
 * @returns {Promise<ChatMessage>}
 */
async function postEventCard(state) {
	const { rolls, ...kept } = state;
	return postCard(null, await renderEventCard(kept), { mode: "gm", rolls, flags: { [FLAG]: kept } });
}

/**
 * An event card's HTML.
 * @param {object} state
 * @returns {Promise<string>}
 */
function renderEventCard(state) {
	return renderCard("tagged-card", {
		kind: "event", icon: "fa-solid fa-bolt-lightning", title: t(`spycraft.events.names.${state.event}`),
		tags: [state.cost ? t("spycraft.events.cost", { count: state.cost, dice: state.dice }) : t("spycraft.events.free", { dice: state.dice })],
		lines: state.lines
	});
}

/* -------------------------------------------- */
/*  What each event does                          */
/* -------------------------------------------- */

/**
 * Each event's effect: fills the card's lines and controls from the form.
 * @type {Record<string, (state: object, form: object, target: Actor|null) => Promise<void>>}
 */
const EFFECTS = {
	async endangeredBystanders(state, form) {
		const result = bystanders({ dice: wholeNumber(form.dice), lower: wholeNumber(form.lower) });
		let count = result.perDie * wholeNumber(form.dice);
		if (!form.perDie && wholeNumber(form.dice)) {
			const roll = await new Roll(`${wholeNumber(form.dice)}d12`).evaluate();
			state.rolls.push(roll);
			count = roll.total;
		}
		state.endangered = count;
		state.lines.push(toneLine(t("spycraft.events.lines.bystanders", { count, tier: caliberNumeral(result.tier) })));
		state.lines.push(toneLine(t("spycraft.events.lines.bystandersExposure"), "bad"));
	},

	async hazard(state, form, target) {
		const kind = HAZARD_KINDS.includes(form.hazard) ? form.hazard : "explosion";
		state.hazard = kind;
		const row = HAZARDS[kind][state.dice] ?? {};
		state.lines.push(toneLine(t(`spycraft.events.hazards.${kind}`)));
		if (kind === "contagion") {
			const options = hazardContagions(state.dice);
			const id = options.length > 1 ? await chooseOption({
				title: t("spycraft.events.hazards.contagion"), label: t("spycraft.events.lines.whichContagion"),
				options: options.map((value) => ({ value, label: contagionName(value) }))
			}) : options[0];
			if (!id) return;
			state.contagion = id;
			state.lines.push(toneLine(t("spycraft.events.lines.contagion", { contagion: contagionName(id) })));
			if (state.dice > EVENT_DICE_LIMIT) state.lines.push(toneLine(t("spycraft.events.lines.extremeDisease"), "bad"));
			state.controls.push("expose");
			return;
		}
		if (kind === "explosion") {
			const distance = row.distance ? await new Roll(row.distance).evaluate() : null;
			if (distance) state.rolls.push(distance);
			state.lines.push(toneLine(distance
				? t("spycraft.events.lines.explosionAway", { squares: distance.total, name: target?.name ?? "—", damage: row.damage, increment: row.increment })
				: t("spycraft.events.lines.explosionOn", { name: target?.name ?? "—", damage: row.damage, increment: row.increment })));
			await explode(state, row, target, distance?.total ?? 0);
			return;
		}
		if (kind === "randomFire") {
			await randomFire(state, row, target, String(form.damage ?? "").trim());
			return;
		}
		if (kind === "runawayVehicle") {
			const roll = await new Roll(row.targets).evaluate();
			state.rolls.push(roll);
			const bonus = gradeBonus("competence", row.grade, threatLevel());
			state.lines.push(toneLine(t("spycraft.events.lines.runaway", {
				count: roll.total, bonus: signed(bonus), grade: caliberNumeral(row.grade), caliber: caliberNumeral(row.caliber)
			})));
			// Each character in its path is rolled against as a ram (Q13; M144): the vehicle's Size and speed set the
			// collision's damage (Table 5.6, p337).
			const size = SIZE_ORDER.includes(form.vehicleSize) ? form.vehicleSize : RUNAWAY_SIZE;
			const mph = Math.max(0, Math.trunc(Number(form.mph)) || 0) || RUNAWAY_MPH;
			state.runaway = { count: roll.total, bonus, size, mph, grade: row.grade };
			state.lines.push(toneLine(t("spycraft.events.runaway.vehicle", { size: t(`spycraft.sizes.${size}`), mph })));
			state.controls.push("runaway");
			return;
		}
		state.pr = row.pr;
		state.lines.push(toneLine(t("spycraft.events.lines.security", { pr: row.pr })));
		state.controls.push("placeDevice");
	},

	async markedForDeath(state, form, target) {
		const tier = assassinTier(state.dice);
		state.lines.push(toneLine(t("spycraft.events.lines.assassin", { name: target?.name ?? "—", tier: caliberNumeral(tier) }), "bad"));
	},

	async mistakenIdentity(state, form, target) {
		if (!target) return;
		const task = eventTask({ dice: state.dice, threatLevel: threatLevel(), retries: wholeNumber(form.retries) });
		state.lines.push(toneLine(t("spycraft.events.lines.mistaken", { name: target.name, challenges: task.challenges, dcs: task.dcs.join(", ") })));
		await postTaskCard({
			actor: target.uuid, skill: "impress", check: "persuasion", attribute: "cha", dc: task.dc, challenges: task.challenges,
			name: t("spycraft.events.names.mistakenIdentity"), dcStep: task.step,
			event: { key: "mistakenIdentity", dice: state.dice }
		});
	},

	async naturesFury(state, form) {
		const [kind, key] = String(form.fury ?? "").split(".");
		await describeFury(state, kind, key);
	},

	async responsibility(state, form) {
		const result = responsibility({ scenes: wholeNumber(form.scenes), hunters: wholeNumber(form.hunters) });
		state.lines.push(toneLine(t("spycraft.events.lines.responsibility", { ...result, tier: caliberNumeral(result.tier), hunterTier: caliberNumeral(result.hunterTier) })));
		state.lines.push(toneLine(t("spycraft.events.lines.responsibilityExposure"), "bad"));
	},

	async rivalApproach(state, form) {
		const offer = rivalApproach(state.dice);
		state.lines.push(toneLine(t("spycraft.events.lines.rival", { tier: caliberNumeral(offer.tier) })));
		state.lines.push(toneLine(form.offer === "join"
			? t("spycraft.events.lines.rivalJoin", { reputation: offer.reputation, netWorth: money(offer.netWorth * activeCampaign().money) })
			: t("spycraft.events.lines.rivalFail", { contact: t(`spycraft.agent.contactGrades.${offer.contact}`) })));
		state.lines.push(toneLine(t("spycraft.events.lines.rivalTeam")));
		// Every agent answers the offer, and one refusal withdraws it (p405; M125).
		state.rival = { offer: form.offer === "join" ? "join" : "fail", dice: state.dice };
		state.controls.push("rivalAccept", "rivalRefuse");
	},

	async shoddyItem(state, form) {
		const [actorId, itemId] = String(form.item ?? "").split(".");
		const item = game.actors.get(actorId)?.items.get(itemId);
		if (!item) return;
		const effect = shoddyItem(state.dice);
		await item.update({ "system.shoddy": Math.max(item.system.shoddy ?? 0, state.dice) });
		state.lines.push(toneLine(effect.worthless
			? t("spycraft.events.lines.worthless", { item: item.name, name: item.parent.name })
			: t("spycraft.events.lines.shoddy", { item: item.name, name: item.parent.name, error: item.system.shoddyError }), "bad"));
	},

	async surpriseChase(state, form) {
		surpriseLine(state, form, "chase");
	},

	async surpriseCombat(state, form) {
		surpriseLine(state, form, "combat");
	},

	async thief(state, form) {
		const result = thief({ tier: wholeNumber(form.tierDice), items: wholeNumber(form.itemDice), caliber: wholeNumber(form.caliberDice) });
		state.lines.push(toneLine(t("spycraft.events.lines.thief", { tier: caliberNumeral(result.tier), items: result.items, caliber: caliberNumeral(result.caliber) })));
	},

	async underReview(state) {
		await setSetting(SETTINGS.review, { dice: state.dice, streak: 0, mission: Number(missionEpoch()) });
		const caliber = getSetting(SETTINGS.missionCaliber);
		const penalty = reviewAccomplishment(state.dice);
		state.lines.push(toneLine(t("spycraft.events.lines.review", {
			caliber: caliberNumeral(reviewCaliber(Math.max(caliber, REVIEW_CALIBER_FLOOR), state.dice)), modifier: signed(penalty.modifier), error: penalty.error,
			objectives: state.dice
		}), "bad"));
	},

	async undesiredAttention(state, form, target) {
		const task = eventTask({ dice: state.dice, threatLevel: threatLevel() });
		const exposure = undesiredExposure(state.dice);
		state.lines.push(toneLine(t("spycraft.events.lines.attention", {
			challenges: task.challenges, dcs: task.dcs.join(", "), reputation: exposure.reputation, netWorth: money(exposure.netWorth * activeCampaign().money)
		})));
		const lead = target ?? playerAgents()[0];
		if (!lead) return;
		await postTaskCard({
			actor: lead.uuid, skill: null, check: null, attribute: null, dc: task.dc, challenges: task.challenges,
			name: t("spycraft.events.names.undesiredAttention"), dcStep: task.step, team: true, anyCheck: true,
			event: { key: "undesiredAttention", dice: state.dice }
		});
	},

	async wanted(state, form) {
		const wave = wantedWave(wholeNumber(form.escapes));
		state.lines.push(toneLine(t(wave.wave === 1 ? "spycraft.events.lines.wanted" : "spycraft.events.lines.wantedAgain", {
			tier: caliberNumeral(wave.tier), officers: playerAgents().length, wave: wave.wave
		}), "bad"));
		const incident = wantedIncident(state.dice);
		if (incident) {
			const { flagInfraction } = await import("./exposure-flags.js");
			for (const actor of playerAgents()) await flagInfraction(actor, "incidents", incident, t("spycraft.events.names.wanted"));
		}
		// The hunt goes on the rest of the mission (p406; M125): the GC starts it, and counts escapes and custody.
		await setSetting(SETTINGS.wanted, { active: true, escapes: wholeNumber(form.escapes), attackedPolice: false, custody: false });
		state.controls.push("startHunt", "wantedEscaped", "wantedCustody");
	}
};

/* -------------------------------------------- */
/*  Wanted, followed through (p406; M125)        */
/* -------------------------------------------- */

/** @returns {{active: boolean, escapes: number, attackedPolice: boolean, custody: boolean}} The team's Wanted state. */
export const wantedState = () => ({ active: false, escapes: 0, attackedPolice: false, custody: false, ...(getSetting(SETTINGS.wanted) ?? {}) });

/** The samples a Wanted manhunt is made from (p406): a police detective, and officers or, from the second wave, SWAT. */
const WANTED_SAMPLES = Object.freeze({ detective: "Police Detective", officers: "Police Officer", swat: "SWAT/Strike Team Member" });

/**
 * Start the Wanted manhunt (p406, p382): the wave's detective, at its Tier, hunts the team with as many officers as
 * the team has characters (SWAT from the second wave on). The detective's side is the Predator. GM only.
 * @returns {Promise<object|null>}
 */
async function startWantedHunt() {
	const wanted = wantedState();
	const agents = playerAgents();
	if (!game.user.isGM || !wanted.active || !agents.length) return warn("spycraft.events.wanted.notActive");
	const wave = wantedWave(wanted.escapes);
	const { makeSampleNpc } = await import("./companions.js");
	const near = agents[0];
	const made = { folder: CAST_FOLDER, flag: "events", flags: { eventCast: { event: "wanted" } } };
	const detective = await makeSampleNpc({ npc: WANTED_SAMPLES.detective, tier: wave.tier, near, count: 1, ...made });
	const officers = await makeSampleNpc({ npc: wave.shoots ? WANTED_SAMPLES.swat : WANTED_SAMPLES.officers, tier: wave.tier, near, count: agents.length, ...made });
	if (!detective) return null;
	const { startConflict } = await import("./conflict.js");
	const answer = await startConflict({
		type: "manhunt", name: t("spycraft.events.wanted.huntName", { wave: wave.wave }),
		// The police are a public faction whose work is catching criminals, so their publicity has no limit (Table 6.13,
		// p385): the hunt runs the rest of the mission (p406).
		setup: { authority: "public" },
		sides: { a: { actors: [detective.uuid, ...(officers ? [officers.uuid] : [])], roller: detective.uuid }, b: { actors: agents.map((actor) => actor.uuid) } }
	});
	await postNote(null, t("spycraft.events.wanted.huntStarted", { wave: wave.wave, tier: caliberNumeral(wave.tier), officers: agents.length }), { mode: "gm" });
	return answer;
}

/**
 * The team escapes the hunt by violence (p406): the next wave comes a Tier higher. The GC says whether they attacked
 * the police, which doubles what springing them from custody costs.
 * @returns {Promise<void>}
 */
async function wantedEscaped() {
	const wanted = wantedState();
	if (!game.user.isGM || !wanted.active) return warn("spycraft.events.wanted.notActive");
	const attacked = wanted.attackedPolice || await confirm(t("spycraft.events.names.wanted"), t("spycraft.events.wanted.attackedAsk"));
	const next = { ...wanted, escapes: wanted.escapes + 1, attackedPolice: attacked };
	await setSetting(SETTINGS.wanted, next);
	const wave = wantedWave(next.escapes);
	await postNote(null, t("spycraft.events.wanted.escaped", { wave: wave.wave, tier: caliberNumeral(wave.tier) }), { mode: "gm" });
}

/** The team is taken into custody (p406): springing them is charged before the next mission. */
async function wantedCustody() {
	const wanted = wantedState();
	if (!game.user.isGM || !wanted.active) return warn("spycraft.events.wanted.notActive");
	await setSetting(SETTINGS.wanted, { ...wanted, custody: true });
	const price = springPrice(wanted.attackedPolice);
	await postNote(null, t("spycraft.events.wanted.custody", { reputation: price.reputation, netWorth: money(price.netWorth * activeCampaign().money) }), { mode: "gm" });
}

/**
 * New Mission ends a Wanted hunt (p406; M125). A team left in custody pays its backers to spring it: each agent 10
 * Reputation or $1,000,000, twice that if they attacked the police, in whichever they keep. GM only.
 * @returns {Promise<void>}
 */
export async function settleWanted() {
	if (!game.user.isGM) return;
	const wanted = wantedState();
	if (!wanted.active) return;
	await setSetting(SETTINGS.wanted, {});
	if (!wanted.custody) return;
	const price = springPrice(wanted.attackedPolice);
	const lines = [];
	for (const actor of playerAgents()) {
		const { key, amount } = await changeStanding(actor, price, -1);
		lines.push(t("spycraft.events.wanted.sprung", { name: actor.name, cost: standingAmount(key, amount) }));
	}
	if (lines.length) await postNote(null, lines.join(" "), { mode: "gm" });
}

/* -------------------------------------------- */
/*  Rival Approach's offer (p404–405; M125)      */
/* -------------------------------------------- */

/** The query that asks an agent's player whether they take the rival's offer. */
const RIVAL_QUERY = `${SYSTEM_ID}.rivalOffer`;

/**
 * What joining the rival pays, as text: Net Worth as money, Reputation counted.
 * @param {"reputation"|"netWorth"} key
 * @param {number} amount Scaled.
 * @returns {string}
 */
const rivalGain = (key, amount) => (key === "netWorth" ? money(amount) : t("spycraft.events.rival.reputation", { count: amount }));

/**
 * An agent's player answers the rival's offer (p405). Runs on their client.
 * @param {{actor: string, offer: string, dice: number}} data
 * @returns {Promise<boolean>}
 */
async function answerRival({ actor: uuid, offer, dice }) {
	const actor = await fromUuid(uuid);
	if (!actor) return false;
	const terms = rivalApproach(dice);
	const key = standingKey(actor.system.allegiance);
	const gain = offer === "join"
		? rivalGain(key, standingValue(key, terms, activeCampaign().money))
		: t(`spycraft.agent.contactGrades.${terms.contact}`);
	return confirm(t("spycraft.events.names.rivalApproach"), t(`spycraft.events.rival.ask.${offer}`, { name: actor.name, gain }));
}

/**
 * Close the offer on its card: its buttons go.
 * @param {ChatMessage} message
 * @param {object} state
 */
async function closeRivalOffer(message, state) {
	const controls = (state.controls ?? []).filter((action) => !["rivalAccept", "rivalRefuse"].includes(action));
	await message.setFlag(SYSTEM_ID, FLAG, { ...state, controls, rival: { ...state.rival, settled: true } });
}

/**
 * The team answers the rival (p404–405): every agent's player is asked, and one refusal withdraws the offer. Struck,
 * a bribe to fail an objective gives each agent a contact of the dice's grade, which needs no check and answers one
 * summons; a bribe to join gives each 1 Reputation or $50,000 a die, in whichever they keep. GM only.
 * @param {ChatMessage} message
 * @param {object} state
 * @returns {Promise<boolean|null>} Whether the deal was struck.
 */
async function rivalAccept(message, state) {
	if (!game.user.isGM || !state.rival || state.rival.settled) return null;
	const agents = playerAgents();
	if (!agents.length) return warn("spycraft.events.rival.noAgents");
	for (const actor of agents) {
		const yes = await askAnswerer(actor, RIVAL_QUERY, answerRival, { actor: actor.uuid, offer: state.rival.offer, dice: state.rival.dice }, {
			timeout: ANSWER_TIMEOUT,
			waiting: t("spycraft.events.rival.waiting", { name: actor.name }),
			away: t("spycraft.request.teammateAway", { name: actor.name }),
			fallback: false
		});
		if (!yes) return rivalRefuse(message, state, actor);
	}
	const terms = rivalApproach(state.rival.dice);
	const lines = [];
	for (const actor of agents) {
		if (state.rival.offer === "join") {
			const { key, amount } = await changeStanding(actor, terms, 1);
			lines.push(t("spycraft.events.rival.joined", { name: actor.name, gain: rivalGain(key, amount) }));
		} else {
			await actor.createEmbeddedDocuments("Item", [{
				name: t("spycraft.events.rival.contactName"), type: "contact",
				system: { base: terms.contact, gainedFrom: "other", description: `<p>${t("spycraft.events.rival.contactText")}</p>` },
				flags: { [SYSTEM_ID]: { [BRIBE_FLAG]: true } }
			}]);
			lines.push(t("spycraft.events.rival.bribed", { name: actor.name, grade: t(`spycraft.agent.contactGrades.${terms.contact}`) }));
		}
	}
	await closeRivalOffer(message, state);
	await postNote(null, [t(`spycraft.events.rival.struck.${state.rival.offer}`), ...lines].join(" "), { mode: "gm" });
	return true;
}

/**
 * Someone refuses (p405): the rival withdraws the offer. GM only.
 * @param {ChatMessage} message
 * @param {object} state
 * @param {Actor} [actor] The agent who refused, when asked.
 * @returns {Promise<false|null>}
 */
async function rivalRefuse(message, state, actor) {
	if (!game.user.isGM || !state.rival || state.rival.settled) return null;
	await closeRivalOffer(message, state);
	await postNote(null, actor ? t("spycraft.events.rival.refusedBy", { name: actor.name }) : t("spycraft.events.rival.refused"), { mode: "gm" });
	return false;
}

/**
 * A Surprise Chase's or Combat's line (p405): the opponents the dice bought.
 * @param {object} state
 * @param {object} form
 * @param {"chase"|"combat"} kind
 */
function surpriseLine(state, form, kind) {
	const result = surprise({ count: wholeNumber(form.dice, { min: 1 }), raise: wholeNumber(form.raise) });
	state.lines.push(toneLine(t(`spycraft.events.lines.${kind}`, { ...result, leaderTier: caliberNumeral(result.leaderTier), followerTier: caliberNumeral(result.followerTier) })));
}

/**
 * An explosion hazard (Table 7.2): Ground Zero so many squares from the
 * chosen character, which the GC places, or on them for 4 dice; its blast
 * rolls and goes on the map as any other.
 * @param {object} state
 * @param {{damage: string, increment: number}} row
 * @param {Actor|null} target
 * @param {number} squares
 */
async function explode(state, row, target, squares) {
	if (!canvas.ready) return;
	const token = target ? actorToken(target) : null;
	const center = token?.object ? tokenCenter(token.object) : null;
	let point = squares || !center ? null : center;
	if (!point) {
		ui.notifications.info(t("spycraft.events.placeExplosion", { squares, name: target?.name ?? "—" }));
		point = await pickPoint(t("spycraft.events.hazards.explosion"), row.increment / 2, "blast", "spycraft.events.placeExplosionHint");
	}
	if (!point) return;
	await placeBlast({ name: t("spycraft.events.hazards.explosion"), point, formula: row.damage, increment: row.increment });
}

/**
 * Random fire (Table 7.2): 1 attack on the chosen character with a grade's
 * NPC attack bonus at the mission's Threat Level, against their Defense; a hit
 * posts the damage the GC gave for the firearm, if any.
 * @param {object} state
 * @param {{grade: number, caliber: number}} row
 * @param {Actor|null} target
 * @param {string} formula
 */
async function randomFire(state, row, target, formula) {
	const bonus = gradeBonus("attack", row.grade, threatLevel());
	const roll = await new Roll(`1d20 + ${bonus}`).evaluate();
	state.rolls.push(roll);
	const defense = target?.system.defense ? attackDefense(target.system.defense) : 10;
	const natural = roll.dice[0]?.total ?? 0;
	const hit = natural > 1 && roll.total >= defense;
	state.lines.push(toneLine(t("spycraft.events.lines.randomFire", {
		name: target?.name ?? "—", grade: caliberNumeral(row.grade), caliber: caliberNumeral(row.caliber), bonus: signed(bonus), result: roll.total, defense
	}), hit ? "bad" : "good"));
	if (!hit || !target) return;
	if (formula && Roll.validate(formula)) {
		const damage = await new Roll(formula).evaluate();
		await postDamageCard(null, {
			weapon: t("spycraft.events.hazards.randomFire"), formula, hits: [{ total: Math.max(0, damage.total), boosted: true }],
			target: target.uuid, targetName: target.name
		}, [damage]);
	} else {
		state.lines.push(toneLine(t("spycraft.events.lines.randomFireDamage", { caliber: caliberNumeral(row.caliber) })));
	}
}

/** A runaway vehicle the GC gives no Size or speed for: a Large car at 30 MPH (Table 5.6, p337; M144). */
const RUNAWAY_SIZE = "L";
const RUNAWAY_MPH = 30;

/**
 * A runaway vehicle (Table 7.2, p402; M144): each character the GC selects (else targets), up to the 1d4 the card
 * rolled, is rolled against with 1d20 + the grade's NPC skill bonus against their Defense, as a ram (Q13). A hit posts
 * the vehicle's collision damage (Table 5.6, p337) for the GC to apply. Once a card.
 * @param {ChatMessage} message
 * @param {object} state
 */
async function runawayRam(message, state) {
	const runaway = state.runaway;
	const victims = chosenActors().filter((actor) => actor.system.defense).slice(0, runaway?.count ?? 0);
	if (!runaway || !victims.length) return warn("spycraft.events.selectCharacters");
	const lines = [];
	const rolls = [];
	const hit = collisionDamage({ size: runaway.size, mph: runaway.mph });
	for (const actor of victims) {
		const roll = await new Roll(`1d20 + ${runaway.bonus}`).evaluate();
		rolls.push(roll);
		const defense = attackDefense(actor.system.defense);
		const hits = runawayHits({ natural: roll.dice[0]?.total ?? 0, total: roll.total, defense });
		lines.push(t(hits ? "spycraft.events.runaway.hit" : "spycraft.events.runaway.miss", { name: actor.name, result: roll.total, defense }));
		if (!hits || !hit) continue;
		const damage = await new Roll(hit.formula).evaluate();
		await postDamageCard(null, {
			target: actor.uuid, targetName: actor.name, weapon: t("spycraft.events.hazards.runawayVehicle"), formula: hit.formula,
			hits: [{ total: damage.total, boosted: true }], types: hit.types, ap: hit.ap || null, qualities: hit.takedown ? ["TKD"] : []
		}, [damage]);
	}
	await message.setFlag(SYSTEM_ID, FLAG, { ...state, controls: (state.controls ?? []).filter((action) => action !== "runaway") });
	await postNote(null, lines.join(" "), { mode: "gm", rolls });
	return true;
}

/* -------------------------------------------- */
/*  A Responsibility's scenes (p402; M144)       */
/* -------------------------------------------- */

/**
 * Keep a Responsibility brought in, for the scenes it lingers (p402): its actor and the last scene it stays for.
 * @param {Actor} actor
 * @param {number} scenes The dice spent on its scenes.
 */
async function logResponsibility(actor, scenes) {
	if (!game.user.isGM) return;
	const entry = { actor: actor.uuid, name: actor.name, untilScene: responsibilityUntil(sceneEpoch(), scenes) };
	await changeEventLog((log) => ({ ...log, responsibilities: [...(log.responsibilities ?? []).slice(-19), entry] }));
}

/**
 * End Scene lets go of each Responsibility whose scenes are over (p402; M144): the GC is told it leaves the story.
 * GM only.
 * @param {number|string} ended The scene count that ended.
 */
export async function endSceneResponsibilities(ended) {
	if (!game.user.isGM) return;
	let leaving = [];
	await changeEventLog((log) => {
		const all = log.responsibilities ?? [];
		leaving = all.filter((entry) => responsibilityLeaves(entry, Number(ended)));
		return leaving.length ? { ...log, responsibilities: all.filter((entry) => !leaving.includes(entry)) } : null;
	});
	if (!leaving.length) return;
	await postNote(null, leaving.map((entry) => t("spycraft.events.responsibility.leaves", { name: fromUuidSync(entry.actor)?.name ?? entry.name })).join(" "), { mode: "gm" });
}

/** Actor flag marking the scene a Responsibility's hurt was last flagged in. */
const RESPONSIBILITY_HURT_FLAG = "responsibilityHurt";

/**
 * A hit on a Responsibility (p402, p438; M144): letting it be harmed, caught or destroyed usually brings exposure, so
 * each player's agent is flagged for allowing harm under the honor code, once a scene, the card naming it. The GC
 * charges it or lets it go.
 * @param {Actor} actor The one hit.
 */
async function onResponsibilityHit(actor) {
	if (actor.getFlag(SYSTEM_ID, "eventCast")?.role !== "responsibility") return;
	// The GC's client keeps the once-a-scene mark, which a player who doesn't own the Responsibility couldn't write.
	await askOrRun(RESPONSIBILITY_QUERY, flagResponsibilityHurt, { actor: actor.uuid });
}

/** The query that has the active GM flag a Responsibility's hurt. */
const RESPONSIBILITY_QUERY = `${SYSTEM_ID}.responsibilityHurt`;

/** Responsibilities being flagged now, by UUID and scene, so hits that land together flag once. */
const HURT_PENDING = new Set();

/**
 * The GC's side of onResponsibilityHit: mark the scene on the Responsibility and flag each player's agent.
 * @param {{actor: string}} data
 * @returns {Promise<boolean>} Whether it was flagged.
 */
async function flagResponsibilityHurt({ actor: uuid }) {
	const actor = fromUuidSync(uuid);
	if (!(actor instanceof Actor)) return false;
	const scene = String(sceneEpoch());
	const pending = `${actor.uuid}|${scene}`;
	if (HURT_PENDING.has(pending) || String(actor.getFlag(SYSTEM_ID, RESPONSIBILITY_HURT_FLAG) ?? "") === scene) return false;
	HURT_PENDING.add(pending);
	try {
		await actor.setFlag(SYSTEM_ID, RESPONSIBILITY_HURT_FLAG, scene);
		const { flagInfraction } = await import("./exposure-flags.js");
		const name = actorToken(actor)?.name ?? actor.name;
		for (const agent of playerAgents()) await flagInfraction(agent, "honorCode", "allowHarm", t("spycraft.events.responsibility.hurt", { name }));
	} finally {
		HURT_PENDING.delete(pending);
	}
	return true;
}

/**
 * Nature's Fury (Table 7.3): the duration rolled, what it does, and the
 * controls that apply it to the selected characters and roll the halfway
 * worsening.
 * @param {object} state
 * @param {string} kind
 * @param {string} key
 */
async function describeFury(state, kind, key) {
	const intensity = furyIntensity(kind, key);
	if (!intensity) return;
	Object.assign(state, { fury: { kind, key } });
	const name = t(`spycraft.events.fury.${kind}.${key}.name`);
	state.lines.push(toneLine(t("spycraft.events.lines.fury", { kind: t(`spycraft.events.fury.${kind}.name`), name })));
	if (intensity.duration) {
		const roll = await new Roll(intensity.duration.formula).evaluate();
		state.rolls.push(roll);
		// Kept for the weather's clock and an earthquake's status (M144).
		state.duration = { count: roll.total, unit: intensity.duration.unit };
		state.lines.push(toneLine(t("spycraft.events.lines.duration", { count: roll.total, unit: t(`spycraft.time.${intensity.duration.unit}`) })));
	}
	state.lines.push(toneLine(t(`spycraft.events.fury.${kind}.${key}.text`)));
	if (intensity.save || intensity.damage || intensity.condition || intensity.penalty || intensity.contagion) state.controls.push("applyFury");
	// Weather that lasts goes on the scene, which Table 5.14 and the wind's penalties read, until the clock ends it (M144).
	if (intensity.weather && intensity.duration) state.controls.push("setWeather");
	// A near or direct lightning strike, and a volcanic bomb (Table 7.3, p403–404; M144).
	if (intensity.strike) state.controls.push("strike");
	if (intensity.bomb) state.controls.push("bomb");
	if (intensity.worsen) state.controls.push("worsen");
}

/* -------------------------------------------- */
/*  The card's buttons                           */
/* -------------------------------------------- */

/**
 * The actors of the tokens the GC has selected, else of those targeted, each once: who an event, or the Hazards
 * tool's environment (module/actions/environment.js), reaches.
 * @returns {Actor[]}
 */
export function chosenActors() {
	const tokens = canvas.tokens?.controlled?.length ? canvas.tokens.controlled : [...(game.user.targets ?? [])];
	return [...new Set(tokens.map((token) => token.actor).filter(Boolean))];
}

/**
 * Nature's Fury on the selected characters (Table 7.3): each makes the save,
 * then takes the damage and the condition its outcome brings. An earthquake also
 * leaves its penalty on them for its duration, its save coming again each round
 * for the intensities that say so (M144); a tornado pulls in those who fail.
 * @param {object} state
 */
async function applyFury(state) {
	const intensity = furyIntensity(state.fury.kind, state.fury.key);
	const actors = chosenActors().filter((actor) => actor.system.saves);
	if (!intensity || !actors.length) return warn("spycraft.events.selectCharacters");
	const lines = [];
	const rolls = [];
	const falls = [];
	for (const actor of actors) {
		// An earthquake's −2 to −8 with attacks and Dex-based skill checks, as long as it lasts (p403; M144).
		if (intensity.penalty) {
			const rounds = state.duration?.count || 1;
			await addStatusWithAdds(actor, "quaking", quakeAdds(intensity.penalty), { rounds, flags: { fury: { ...state.fury } } });
			lines.push(t("spycraft.events.weather.quaking", { name: actor.name, penalty: intensity.penalty, rounds }));
		}
		const result = await furyOn(actor, state.fury, { lines, rolls });
		if (result.fall) falls.push(result.fall);
	}
	if (lines.length) await postNote(null, lines.join(" "), { mode: "gm", rolls });
	// Thrown from a tornado, each falls from their own height (p404, p336).
	if (falls.length) {
		const { openFall } = await import("./falling.js");
		for (const { actor, feet } of falls) await openFall([actor], { feet });
	}
	return true;
}

/**
 * What one intensity does to one character (Table 7.3, p403–404): the save, the damage and condition its outcome
 * brings, and on a failed save a wind's or flood's push (M144) or a tornado's pull. The contagion it brings (a volcano's
 * gas, a flash freeze's cold) comes whatever the save.
 * @param {Actor} actor
 * @param {{kind: string, key: string}} fury
 * @param {{lines: string[], rolls: Roll[]}} report Lines and rolls for the GC's note.
 * @returns {Promise<{saved: boolean|null, fall: {actor: Actor, feet: number}|null}>}
 */
async function furyOn(actor, fury, { lines, rolls }) {
	const intensity = furyIntensity(fury.kind, fury.key);
	const reason = t(`spycraft.events.fury.${fury.kind}.${fury.key}.name`);
	let saved = null;
	if (intensity.save) {
		// Nature's fury, which Rough Living reads (p45, p402; M151).
		const card = await rollSave(actor, intensity.save.key, { dc: intensity.save.dc, reason, against: HAZARD_AGAINST.fury });
		saved = card ? cardOutcome(cardState(card)).success === true : false;
	}
	const outcome = furyOutcome(intensity, saved);
	if (outcome.damage && intensity.damage) {
		const roll = await new Roll(intensity.damage.formula).evaluate();
		const amount = outcome.half ? Math.floor(roll.total / 2) : roll.total;
		await applyDamage(actor, { amounts: [amount], types: intensity.damage.types, reason, source: `fury-${actor.id}` });
	}
	if (outcome.condition && intensity.condition) await addStatus(actor, intensity.condition);
	let fall = null;
	if (saved === false && intensity.push) {
		// Blown away (p403–404): the roll times the step, and 1d6 lethal for each full step of the push's damage.
		const roll = await new Roll(intensity.push.formula).evaluate();
		rolls.push(roll);
		const pushed = pushedBy(intensity.push, roll.total);
		// A wind blows them the way it blows, where the scene says which (M144); a flood's way is the GC's.
		const windTo = intensity.weather?.wind ? (actorToken(actor)?.parent ?? canvas.scene)?.getFlag(SYSTEM_ID, "weather.windTo") : "";
		lines.push(WIND_DIRECTIONS.includes(windTo)
			? t("spycraft.events.weather.pushedToward", { name: actor.name, feet: pushed.feet, direction: t(`spycraft.events.weather.directions.${windTo}`) })
			: t("spycraft.events.weather.pushed", { name: actor.name, feet: pushed.feet }));
		if (pushed.dice) {
			const damage = await new Roll(`${pushed.dice}d6`).evaluate();
			rolls.push(damage);
			await applyDamage(actor, { amounts: [damage.total], types: ["lethal"], reason, source: `fury-push-${actor.id}` });
		}
	}
	if (saved === false && intensity.tornado) {
		// Pulled in for 2d6 rounds at 1d10 lethal a round, then thrown 1d4 miles from 2d20+20 ft. (p404).
		const [time, miles, height] = await Promise.all([TORNADO.rounds, TORNADO.miles, TORNADO.height].map((formula) => new Roll(formula).evaluate()));
		const damage = await new Roll(`${time.total}${TORNADO.damage.slice(1)}`).evaluate();
		rolls.push(time, miles, height, damage);
		await applyDamage(actor, { amounts: [damage.total], types: ["lethal"], reason, source: `fury-tornado-${actor.id}` });
		lines.push(t("spycraft.events.weather.tornado", { name: actor.name, rounds: time.total, damage: damage.total, miles: miles.total, feet: height.total }));
		fall = { actor, feet: height.total };
	}
	if (intensity.contagion) {
		const line = await exposeTo(actor, intensity.contagion, reason);
		if (line) lines.push(line);
	}
	return { saved, fall };
}

/* -------------------------------------------- */
/*  Nature's Fury's weather (M144)               */
/* -------------------------------------------- */

/** Scene flag holding the weather a Nature's Fury card set: {kind, key, weather, snow, fall, start, halfway, ends, halfwayDone}. */
const WEATHER_FLAG = "furyWeather";

/**
 * A linked token put on or taken off a scene in wind: its actor's Speed reads that wind or stops.
 * @param {TokenDocument} token
 */
function rederiveTokenWind(token) {
	if (token.actorLink && token.actor && windOf(token.parent)) rederiveActors([token.actor]);
}

/** Flag on the GC's halfway note: {kind, key, snow, done}. */
const HALFWAY_FLAG = "furyHalfway";

/**
 * Work out again the actors of a scene's tokens, whose Speed and attacks read its wind.
 * @param {Scene} scene
 */
function rederiveScene(scene) {
	rederiveActors(new Set(scene.tokens.contents.map((token) => token.actor).filter(Boolean)));
}

/**
 * Set a Nature's Fury card's weather on the scene being viewed (Table 7.3, p403–404; Table 5.14, p353): its fog, rain
 * or snow, storm and wind flags, which the senses, the vehicle hazards and the wind's penalties read, and when it ends
 * and turns halfway. Weather an earlier card set there, and still holding, gives way. Rain or snow asks which. GM only.
 * @param {ChatMessage|null} message
 * @param {object} state
 * @returns {Promise<Scene|null>}
 */
export async function setWeather(message, state) {
	const scene = canvas.scene;
	if (!game.user.isGM || !scene) return warn("spycraft.events.weather.noScene");
	const { kind, key } = state.fury ?? {};
	const intensity = furyIntensity(kind, key);
	if (!intensity?.weather) return null;
	const name = t(`spycraft.events.fury.${kind}.${key}.name`);
	let snow = intensity.snow ? true : state.snow;
	if (snow == null && furyAsksFall(kind, intensity)) {
		const fall = await chooseOption({
			title: name, label: t("spycraft.events.weather.fall"),
			options: ["rain", "snow"].map((value) => ({ value, label: t(`spycraft.mapReading.falls.${value}`) }))
		});
		if (!fall) return null;
		snow = fall === "snow";
	}
	const weather = furyWeather(intensity, { snow: Boolean(snow) });
	// The way a wind blows, asked once it blows (p297, p403–404).
	const windTo = weather.wind ? await askWindDirection(scene, name) : "";
	if (windTo === null) return null;
	const duration = state.duration ?? { count: (await new Roll(intensity.duration.formula).evaluate()).total, unit: intensity.duration.unit };
	// What the last card set here gives way, where nobody has changed it since.
	const update = releaseWeather(scene, scene.getFlag(SYSTEM_ID, WEATHER_FLAG));
	for (const [group, level] of Object.entries(weather)) update[`flags.${SYSTEM_ID}.weather.${group}`] = level;
	// Whether it falls as rain or snow, and the wind's way, kept with what the card set so they go when the weather does.
	const fall = kind === "rainSnow" ? (snow ? "snow" : "rain") : "";
	if (fall) update[`flags.${SYSTEM_ID}.weather.fall`] = fall;
	if (windTo) update[`flags.${SYSTEM_ID}.weather.windTo`] = windTo;
	const clock = furyClock({ start: game.time.worldTime, count: duration.count, unit: duration.unit });
	update[`flags.${SYSTEM_ID}.${WEATHER_FLAG}`] = { kind, key, weather, snow: Boolean(snow), fall, windTo, ...clock, halfwayDone: false };
	await scene.update(update);
	// The halfway roll reads whether it fell as snow.
	if (message && snow != null) await message.setFlag(SYSTEM_ID, FLAG, { ...state, snow: Boolean(snow) });
	await postNote(null, t("spycraft.events.weather.set", { name, scene: scene.name, time: unitText(duration.count, duration.unit) }), { mode: "gm" });
	return scene;
}

/**
 * Ask the GC which way a wind blows (M144): the way the scene's wind already blows, kept first (a worsening card's), then
 * a d8 roll, then each compass point.
 * @param {Scene} scene
 * @param {string} name The card's intensity, for the title.
 * @returns {Promise<string|null>} A WIND_DIRECTIONS key, or null if closed.
 */
async function askWindDirection(scene, name) {
	const label = (direction) => t("spycraft.events.weather.toward", { direction: t(`spycraft.events.weather.directions.${direction}`) });
	const current = scene.getFlag(SYSTEM_ID, "weather.windTo");
	const choice = await chooseOption({
		title: name, label: t("spycraft.events.weather.windTo"),
		options: [
			...(WIND_DIRECTIONS.includes(current) ? [{ value: current, label: t("spycraft.events.weather.keepDirection", { direction: label(current) }) }] : []),
			{ value: "roll", label: t("spycraft.events.weather.rollDirection") },
			...WIND_DIRECTIONS.map((value) => ({ value, label: label(value) }))
		]
	});
	if (choice !== "roll") return choice;
	const roll = await new Roll("1d8").evaluate();
	const direction = rolledWindDirection(roll.total);
	await postNote(null, t("spycraft.events.weather.rolledDirection", { name, direction: label(direction) }), { mode: "gm", rolls: [roll] });
	return direction;
}

/**
 * The scene update that unsets each weather flag a Nature's Fury card set and that still holds what it set. The
 * `updateScene` hook works the scene's actors out again once it's written.
 * @param {Scene} scene
 * @param {object|undefined} held The scene's WEATHER_FLAG.
 * @returns {object}
 */
function releaseWeather(scene, held) {
	const update = {};
	const set = { ...held?.weather, ...(held?.fall ? { fall: held.fall } : {}), ...(held?.windTo ? { windTo: held.windTo } : {}) };
	for (const [group, level] of Object.entries(set)) {
		if (scene.getFlag(SYSTEM_ID, `weather.${group}`) === level) update[`flags.${SYSTEM_ID}.weather.${group}`] = "";
	}
	return update;
}

/**
 * Take a scene's Nature's Fury weather off: each flag it set that still holds what it set, and its clock.
 * @param {Scene} scene
 * @param {object} held The scene's WEATHER_FLAG.
 */
async function clearWeather(scene, held) {
	await scene.update({ ...releaseWeather(scene, held), ...deletionUpdate(`flags.${SYSTEM_ID}.${WEATHER_FLAG}`) });
}

/**
 * As the game clock moves, set weather runs its course (Table 7.3, p403–404; M144): at its halfway point the GC gets a
 * note whose button rolls whether it worsens, and once its duration is over it clears. The active GC's client.
 */
async function tickWeather() {
	const now = game.time.worldTime;
	for (const scene of game.scenes.contents) {
		const held = scene.getFlag(SYSTEM_ID, WEATHER_FLAG);
		if (!held?.ends) continue;
		const intensity = furyIntensity(held.kind, held.key);
		const due = furyClockDue(held, now, Boolean(intensity?.worsen));
		const name = t(`spycraft.events.fury.${held.kind}.${held.key}.name`);
		// Weather that's over by the time the clock gets there has no halfway roll left to make.
		if (due.halfway && !due.ended) {
			await scene.setFlag(SYSTEM_ID, WEATHER_FLAG, { ...held, halfwayDone: true });
			await postNote(null, t("spycraft.events.weather.halfway", { name, scene: scene.name }), {
				mode: "gm", flags: { [HALFWAY_FLAG]: { kind: held.kind, key: held.key, snow: held.snow, done: false } }
			});
		}
		if (due.ended) {
			await clearWeather(scene, held);
			await postNote(null, t("spycraft.events.weather.ended", { name, scene: scene.name }), { mode: "gm" });
		}
	}
}

/**
 * The halfway note's button, for the GC: the d10 that may worsen the weather (rollWorsen), once.
 * @param {ChatMessage} message
 * @param {HTMLElement} html
 */
function activateHalfway(message, html) {
	const state = flagState(message, HALFWAY_FLAG);
	if (!state || state.done || !game.user.isGM) return;
	appendControls(html, [{ action: "worsen", icon: CONTROL_ICONS.worsen, label: t("spycraft.events.controls.worsen") }], "furyHalfway", async () => {
		const current = flagState(game.messages.get(message.id) ?? message, HALFWAY_FLAG);
		if (!current || current.done) return null;
		await message.setFlag(SYSTEM_ID, HALFWAY_FLAG, { ...current, done: true });
		return rollWorsen(message, { fury: { kind: current.kind, key: current.key }, snow: current.snow });
	});
}

/**
 * The object or character a lightning strike or a volcanic bomb hits: the one the GC targets, else the first selected.
 * @returns {Actor|null}
 */
const struckActor = () => [...(game.user.targets ?? [])][0]?.actor ?? chosenActors()[0] ?? null;

/**
 * A near or direct lightning strike (Table 7.3, p403; M144): 4d10+20 electrical and fire damage to the object or
 * character the GC targets (else the first selected), and a direct strike leaves a character sprawled. Once a card.
 * @param {ChatMessage} message
 * @param {object} state
 */
async function lightningStrike(message, state) {
	const intensity = furyIntensity(state.fury?.kind, state.fury?.key);
	const target = struckActor();
	if (!intensity?.strike || !target) return warn("spycraft.events.weather.strikeWhom");
	const roll = await new Roll(intensity.strike.formula).evaluate();
	await applyDamage(target, { amounts: [roll.total], types: intensity.strike.types, reason: t("spycraft.events.controls.strike"), source: `fury-strike-${target.id}` });
	if (intensity.strike.sprawls && target.system?.saves) await addStatus(target, "sprawled");
	await message.setFlag(SYSTEM_ID, FLAG, { ...state, controls: (state.controls ?? []).filter((action) => action !== "strike") });
	const key = intensity.strike.sprawls ? "spycraft.events.weather.struckDown" : "spycraft.events.weather.struck";
	await postNote(null, t(key, { name: target.name, damage: roll.total }), { mode: "gm", rolls: [roll] });
	return true;
}

/**
 * A volcanic bomb (Table 7.3, p404; M144): the GC spends the eruption's dice to hit the character targeted (else the
 * first selected) with 1d10 fire and stress damage a die. Each bomb costs its dice again.
 * @param {object} state
 */
async function volcanicBombOn(state) {
	const intensity = furyIntensity(state.fury?.kind, state.fury?.key);
	const target = struckActor();
	if (!intensity?.bomb || !target) return warn("spycraft.events.weather.strikeWhom");
	const bomb = volcanicBomb(intensity.bomb);
	if (!(await spendGcDice(bomb.dice))) return null;
	const roll = await new Roll(bomb.formula).evaluate();
	await applyDamage(target, { amounts: [roll.total], types: bomb.types, reason: t("spycraft.events.controls.bomb"), source: `fury-bomb-${target.id}` });
	await postNote(null, t("spycraft.events.weather.bombed", { name: target.name, damage: roll.total, dice: bomb.dice }), { mode: "gm", rolls: [roll] });
	return true;
}

/**
 * An earthquake's save comes again as each round starts while it lasts (Table 7.3, p403; M144): every combatant still
 * quaking from an intensity whose save comes each round makes it, with its damage and fall. The active GC's client.
 * @param {Combat} combat
 */
async function quakeRound(combat) {
	if (!game.user.isActiveGM) return;
	const lines = [];
	const rolls = [];
	for (const actor of new Set(combat.combatants.contents.map((combatant) => combatant.actor).filter(Boolean))) {
		const fury = actor.effects.find((effect) => effect.active && effect.statuses.has("quaking"))?.getFlag(SYSTEM_ID, "fury");
		if (!fury || !furyIntensity(fury.kind, fury.key)?.each) continue;
		await furyOn(actor, fury, { lines, rolls });
	}
	if (lines.length) await postNote(null, lines.join(" "), { mode: "gm", rolls });
}

/**
 * The GC's halfway d10 (Table 7.3): whether the weather worsens, and to what.
 * @param {ChatMessage} message
 * @param {object} state
 */
async function rollWorsen(message, state) {
	const intensity = furyIntensity(state.fury.kind, state.fury.key);
	const roll = await new Roll("1d10").evaluate();
	// A severe wind's 1 is a dust storm or a tornado as suits the terrain, and a storm's worsening falls as rain or snow
	// (p404; M137): the GC picks when the page leaves a choice. Closing the choice takes the first.
	const choices = furyWorsenChoices(intensity, roll.total, { snow: state.snow });
	const name = (key) => t(`spycraft.events.fury.${state.fury.kind}.${key}.name`);
	const picked = choices.length > 1
		? await chooseOption({ title: t("spycraft.events.worsenChoice", { roll: roll.total }), options: choices.map((key) => ({ value: key, label: name(key) })) })
		: null;
	const to = picked ?? choices[0] ?? null;
	const text = to
		? t("spycraft.events.worsens", { name: name(to), roll: roll.total })
		: t("spycraft.events.holds", { roll: roll.total });
	await postNote(null, text, { mode: "gm", rolls: [roll] });
	if (!to) return;
	const next = { event: "naturesFury", dice: 0, cost: 0, target: null, lines: [], controls: [], rolls: [] };
	await describeFury(next, state.fury.kind, to);
	await postEventCard(next);
}

/**
 * Weather a gadget makes (Weather control, p283; M122): a Nature's Fury card of the intensity picked, which spends no
 * action dice, with its usual buttons. The GC's client.
 * @param {string} kind
 * @param {string} key
 * @param {{source: string}} options Who made it, and with what, for the card's first line.
 * @returns {Promise<ChatMessage|null>}
 */
export async function bringWeather(kind, key, { source }) {
	if (!game.user.isGM || !furyIntensity(kind, key)) return null;
	const state = { event: "naturesFury", dice: furyIntensity(kind, key).dice ?? 0, cost: 0, target: null, lines: [toneLine(source)], controls: [], rolls: [] };
	await describeFury(state, kind, key);
	return postEventCard(state);
}

/**
 * Expose the selected characters to a contagion hazard's contagion (Table 7.2).
 * @param {object} state
 */
async function exposeChosen(state) {
	const actors = chosenActors();
	if (!actors.length) return warn("spycraft.events.selectCharacters");
	const lines = [];
	for (const actor of actors) {
		const text = await exposeTo(actor, state.contagion, t("spycraft.events.hazards.contagion"));
		if (text) lines.push(text);
	}
	if (lines.length) await postNote(null, lines.join(" "), { mode: "gm" });
	return true;
}

/**
 * Add the event card's buttons for the GC.
 * @param {ChatMessage} message
 * @param {HTMLElement} html
 */
function activateEventCard(message, html) {
	const state = eventState(message);
	if (!state || !game.user.isGM) return;
	const controls = (state.controls ?? []).map((action) => ({ action, icon: CONTROL_ICONS[action], label: t(`spycraft.events.controls.${action}`) }));
	if (message.whisper?.length) controls.push({ action: "reveal", icon: "fa-solid fa-eye", label: t("spycraft.events.controls.reveal") });
	if (!controls.length) return;
	appendControls(html, controls, "eventAction", async (button) => {
		const current = game.messages.get(message.id) ?? message;
		const now = eventState(current);
		switch (button.dataset.eventAction) {
			case "applyFury": return applyFury(now);
			// Nature's Fury's weather, a lightning strike and a volcanic bomb (Table 7.3, p403–404; M144).
			case "setWeather": return setWeather(current, now);
			case "strike": return lightningStrike(current, now);
			case "bomb": return volcanicBombOn(now);
			// A runaway vehicle's rams (Table 7.2, p402; M144).
			case "runaway": return runawayRam(current, now);
			case "worsen": return rollWorsen(current, now);
			case "expose": return exposeChosen(now);
			case "placeDevice": {
				const { placeDevice } = await import("./security.js");
				return placeDevice({ pr: now.pr });
			}
			// The NPCs the event brings (p401–406; M125).
			case "bringCast": return bringCast(now);
			// Wanted, followed through (p406; M125).
			case "startHunt": return startWantedHunt();
			case "wantedEscaped": return wantedEscaped();
			case "wantedCustody": return wantedCustody();
			// Rival Approach's offer (p405; M125).
			case "rivalAccept": return rivalAccept(current, now);
			case "rivalRefuse": return rivalRefuse(current, now);
			case "reveal": return current.update({ whisper: [], blind: false });
			default: return null;
		}
	});
}

/** Icons for the event card's buttons. */
const CONTROL_ICONS = Object.freeze({
	applyFury: "fa-solid fa-cloud-bolt",
	setWeather: "fa-solid fa-cloud-sun-rain",
	strike: "fa-solid fa-bolt",
	bomb: "fa-solid fa-volcano",
	runaway: "fa-solid fa-car-burst",
	worsen: "fa-solid fa-dice-d10",
	expose: "fa-solid fa-biohazard",
	placeDevice: "fa-solid fa-shield-halved",
	bringCast: "fa-solid fa-people-group",
	startHunt: "fa-solid fa-handcuffs",
	wantedEscaped: "fa-solid fa-person-running",
	wantedCustody: "fa-solid fa-building-shield",
	rivalAccept: "fa-solid fa-handshake",
	rivalRefuse: "fa-solid fa-hand"
});

/**
 * Post the note that a character targeted for liquidation is Marked for Death
 * (p442), with a button for the GC to bring the event free (p401).
 * @param {Actor} actor
 * @param {string} text
 * @param {Roll} roll
 * @returns {Promise<ChatMessage>}
 */
export async function postMarkedPrompt(actor, text, roll) {
	return postEventPrompt(actor, text, "markedForDeath", { rolls: [roll] });
}

/**
 * Post the GC a note with a button that brings an event another rule prompts, free (p401), aimed at a character:
 * liquidation's Marked for Death (p442), a Wanted Subplot's Wanted event (p61).
 * @param {Actor} actor
 * @param {string} text
 * @param {string} event
 * @param {{rolls?: Roll[]}} [options]
 * @returns {Promise<ChatMessage>}
 */
export async function postEventPrompt(actor, text, event, { rolls = [] } = {}) {
	return postNote(actor, text, { rolls, mode: "gm", flags: { [PROMPT_FLAG]: { event, target: actor.uuid } } });
}

/**
 * Add the button that brings a prompted event, for the GC.
 * @param {ChatMessage} message
 * @param {HTMLElement} html
 */
function activatePrompt(message, html) {
	const prompt = flagState(message, PROMPT_FLAG);
	if (!prompt || !game.user.isGM) return;
	appendControls(html, [{ action: "bring", icon: ICON, label: t(`spycraft.events.names.${prompt.event}`) }], "eventPrompt", async () => {
		const target = prompt.target ? fromUuidSync(prompt.target) : null;
		return promptEvent(prompt.event, { target, prompted: true });
	});
}

/** Flag on the GC's note holding dice only some events may spend: {events, target, left, source}. */
const BUDGET_FLAG = "eventBudget";

/** Each budgeted event's button icon. */
const BUDGET_ICONS = Object.freeze({ surpriseChase: "fa-solid fa-car-side", surpriseCombat: "fa-solid fa-crosshairs", wanted: "fa-solid fa-handcuffs" });

/**
 * Post the GC a note holding dice that may only bring some events on a character, whose buttons spend them:
 * a Nemesis' or Impending Doom's surprise dice (p60–61), the Prey's dice for the Predator alone (p379–380). GM only.
 * @param {object} input
 * @param {Actor|null} input.actor   Who the note is about.
 * @param {string} input.text
 * @param {string[]} input.events    The events the dice may bring.
 * @param {number} input.dice
 * @param {Actor|null} input.target  Who the events are aimed at.
 * @param {string} [input.source]    The UUID of a Subplot the dice last only while it's active.
 * @returns {Promise<ChatMessage>}
 */
export async function postEventBudget({ actor = null, text, events, dice, target, source = "" }) {
	return postNote(actor, text, { mode: "gm", flags: { [BUDGET_FLAG]: { events, target: target?.uuid ?? "", left: dice, source } } });
}

/**
 * The budget note's buttons, for the GC: each event, paid from the dice left.
 * @param {ChatMessage} message
 * @param {HTMLElement} html
 */
function activateBudget(message, html) {
	const state = flagState(message, BUDGET_FLAG);
	if (!state || !game.user.isGM || !(state.left > 0)) return;
	const controls = state.events.map((event) => ({
		action: event, icon: BUDGET_ICONS[event] ?? ICON,
		label: t("spycraft.conflictScenes.diceButton", { event: t(`spycraft.events.names.${event}`), left: state.left })
	}));
	appendControls(html, controls, "eventBudget", async (button) => {
		const current = flagState(game.messages.get(message.id) ?? message, BUDGET_FLAG);
		if (!(current?.left > 0)) return null;
		if (current.source && !fromUuidSync(current.source)?.system.active) return warn("spycraft.subplot.surpriseGone");
		const target = current.target ? fromUuidSync(current.target) : null;
		const card = await promptEvent(button.dataset.eventBudget, { target, prompted: true, budget: current.left });
		const spent = eventState(card)?.dice ?? 0;
		if (!spent) return null;
		return message.setFlag(SYSTEM_ID, BUDGET_FLAG, { ...current, left: Math.max(0, current.left - spent) });
	});
}

/* -------------------------------------------- */
/*  Under Review                                 */
/* -------------------------------------------- */

/**
 * A Profession/Accomplishment check (p148): its DC from the mission's Threat
 * Level, and a review's −2 and 1 more error range a die (p406).
 * @param {Actor} actor
 * @param {{typedDc: number|null}} context
 * @returns {Promise<import("./check.js").CheckSituation>}
 */
async function accomplishmentSituation(actor, { typedDc }) {
	// A freelancer makes it as the mission starts, anyone else as it ends (p148; M116): the Intel Phase stands for the
	// start. Made at the other end, the card says so for the GC.
	const when = accomplishmentWhen(actor.system.allegiance);
	const offTime = (when === "start") !== inIntelPhase();
	const review = currentReview();
	const penalty = reviewAccomplishment(review.dice);
	// Pushing Your Luck: as much more threat range as error range, up to the Charisma bonus (p148).
	const most = pushLimit(actor.system.attributes?.cha?.mod ?? 0);
	const asked = await askNumber({
		title: t("spycraft.events.pushLuck.title"), label: t("spycraft.events.pushLuck.label"),
		hint: t("spycraft.events.pushLuck.hint", { max: most }), value: 0, min: 0, max: most, icon: "fa-solid fa-clover"
	});
	if (asked === null) return false;
	const push = Math.min(most, Math.max(0, Math.trunc(asked)));
	const reasons = [
		...(review.dice ? [t("spycraft.events.reviewCheck", { dice: review.dice })] : []),
		...(push ? [t("spycraft.events.pushLuck.line", { range: push })] : []),
		...(offTime ? [t(`spycraft.events.accomplishmentWhen.${when}`)] : [])
	];
	return {
		dc: typedDc ?? accomplishmentDc(threatLevel()),
		modifier: penalty.modifier,
		error: penalty.error + push,
		threat: push,
		...(reasons.length ? { reason: reasons.join(" · ") } : {})
	};
}

/**
 * A settled Accomplishment check writes its tier into the mission ledger, for the reward (p148; M116). Active GC's
 * client, as the card posts or changes.
 * @param {ChatMessage} message
 */
async function recordAccomplishment(message) {
	if (game.user !== game.users.activeGM) return;
	const state = cardState(message);
	if (state?.skill !== "profession" || state.check !== "accomplishment" || state.missionCount !== missionEpoch()) return;
	const actor = fromUuidSync(state.actor);
	if (actor?.type !== "agent") return;
	const entry = accomplishmentOf(tierOf(state));
	if (!entry || (currentMission().agents[actor.id]?.accomplishment ?? "none") === entry) return;
	const { changeMission } = await import("./mission.js");
	await changeMission((ledger) => {
		ledger.agents[actor.id] = { ...(ledger.agents[actor.id] ?? {}), accomplishment: entry };
	});
	await postNote(actor, entry === "none" ? t("spycraft.events.accomplishmentFailed", { name: actor.name })
		: t("spycraft.events.accomplishmentRecorded", { name: actor.name, result: t(`spycraft.mission.accomplishment.${entry}`) }), { mode: "gm" });
}

/**
 * A review moves on as the team meets or fails an objective (p406): it ends
 * once they meet as many in a row as its dice; a failure starts the count
 * again. GM only.
 * @param {"met"|"failed"} outcome
 */
export async function reviewObjective(outcome) {
	const review = currentReview();
	if (!game.user.isGM || !review.dice) return;
	const next = reviewProgress(review, outcome);
	if (next.ended) {
		await setSetting(SETTINGS.review, {});
		await postNote(null, t("spycraft.events.reviewEnded"), { mode: "gm" });
		return;
	}
	await setSetting(SETTINGS.review, { ...review, streak: next.streak });
}

/**
 * Lift a review by hand. GM only.
 */
export async function endReview() {
	if (game.user.isGM) await setSetting(SETTINGS.review, {});
}

/* -------------------------------------------- */
/*  A Complex Task's fallout                      */
/* -------------------------------------------- */

/**
 * What an event's Complex Task brings when it fails for good (p402, p406): an
 * undesired attention's story goes public and every character on the team
 * loses 3 Reputation or $150,000 of Net Worth a die. A mistaken identity
 * stays mistaken until the character and their double meet the NPC; the
 * task may begin again with every DC 5 higher. Active GC's client, once.
 * @param {object} task The task card's state.
 */
export async function eventTaskFailed(task) {
	if (task.event?.key === "mistakenIdentity") {
		await postNote(null, t("spycraft.events.mistakenFailed"), { mode: "gm" });
		return;
	}
	if (task.event?.key !== "undesiredAttention") return;
	const loss = undesiredExposure(task.event.dice);
	const scale = activeCampaign().money;
	await Actor.implementation.updateDocuments(playerAgents().map((actor) => {
		const key = standingKey(actor.system.allegiance);
		return { _id: actor.id, [`system.${key}`]: actor.system[key] - standingValue(key, loss, scale) };
	}));
	await postNote(null, t("spycraft.events.attentionFailed", { reputation: loss.reputation, netWorth: money(standingValue("netWorth", loss, scale)) }), { mode: "gm" });
}

/** Called during init. */
export function registerEvents() {
	CONFIG.queries[RIVAL_QUERY] = answerRival;
	CONFIG.queries[RESPONSIBILITY_QUERY] = flagResponsibilityHurt;
	// What the team brings home, for the next Under Review; and a Wanted hunt ends with the mission (p406; M125).
	registerMissionEnd(logGearHome, { order: MISSION_END_ORDER.gearHome });
	registerMissionStart(settleWanted, { order: MISSION_START_ORDER.wanted });
	// A Responsibility whose scenes are over leaves the story (p402; M144).
	registerSceneEnd(({ ended }) => endSceneResponsibilities(ended), { order: SCENE_END_ORDER.responsibilities });
	Hooks.on("renderChatMessageHTML", activateEventCard);
	Hooks.on("renderChatMessageHTML", activatePrompt);
	Hooks.on("renderChatMessageHTML", activateBudget);
	// Nature's Fury's weather runs on the clock, an earthquake's save comes each round, and the scene's wind is read
	// again when its flags change (Table 7.3, p403–404; M144). A Responsibility hurt flags its exposure (p402).
	Hooks.on("renderChatMessageHTML", activateHalfway);
	onClockTick(tickWeather);
	onRoundStart(quakeRound);
	// A linked actor reads the wind of a scene that holds its token, the active one first (module/actions/weather.js):
	// worked out again as a scene's wind or the active scene changes, and as its token comes onto or off a windy scene.
	// Actors are first prepared before the scenes are, so those in wind are worked out once the world is ready.
	Hooks.on("updateScene", (scene, changed) => {
		if (foundry.utils.hasProperty(changed, `flags.${SYSTEM_ID}.weather`) || ("active" in changed && windOf(scene))) rederiveScene(scene);
	});
	for (const hook of ["createToken", "deleteToken"]) Hooks.on(hook, rederiveTokenWind);
	Hooks.once("ready", () => {
		for (const scene of windyScenes()) rederiveScene(scene);
	});
	onHitLanded((actor) => onResponsibilityHit(actor));
	Hooks.on("createChatMessage", recordError);
	registerCheckSituation("profession.accomplishment", accomplishmentSituation);
	for (const hook of ["createChatMessage", "updateChatMessage"]) {
		Hooks.on(hook, (message) => recordAccomplishment(message).catch((error) => console.error(error)));
	}
	registerTaskKind("event", { onFailed: eventTaskFailed });
}
