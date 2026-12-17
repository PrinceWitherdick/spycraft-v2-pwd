import { commitCheckChange, consequenceLabel, registerCardAction } from "../chat/check-card.js";
import { postCard, renderCard } from "../chat/cards.js";
import { localizeMessage, t, warn } from "../i18n.js";
import { askAnswerer, keyedQueue } from "../queries.js";
import { hitSnapshot } from "../rules/apply-hits.js";
import { SYSTEM_ID } from "../system-id.js";
import { UNDO_FLAG } from "./hit-undo.js";
import { shockedItem } from "../rules/repair.js";
import { EXPOSURE } from "../rules/attribute-damage.js";
import { cardOutcome, saveResolvable } from "../rules/check-card.js";
import { COVER_FIRE } from "../rules/combat.js";
import {
	DAMAGE_KINDS,
	LIMBS,
	SUBDUAL_THRESHOLDS,
	damageSaveDc,
	healthConditions,
	itemCondition,
	itemFailedSaves,
	itemSaveBonus,
	knockoutTime,
	reduceDamage,
	qualitySaveBonus,
	woundConditions
} from "../rules/damage.js";
import { incorporealHit } from "../rules/gadgets.js";
import { hasQuality } from "../rules/gear-codes.js";
import { cutHit, ownDamageCuts, planDazzle, planFatal, planInjury, planNamedInjury, planSpecialHit, planStandardHit, shotAmount } from "../rules/hits.js";
import { REACTIVE_ARMOR_DR, flammableFire } from "../rules/vehicle-qualities.js";
import { CONSTRUCT_INTERNAL_DAMAGE, PRESENCE_QUALITIES } from "../rules/npc-qualities.js";
import { electricalFluid } from "../rules/initiative.js";
import { damageAttribute } from "./attribute-damage.js";
import { activeCampaign } from "./campaign.js";
import { campaignHit } from "../rules/campaign-qualities.js";
import { stressScale } from "../rules/class-abilities.js";
import { coolCustomerScene } from "./cool-customer.js";
import { addStatus, addStatuses, gainConditionOn, removeStatuses, swapLines } from "./conditions.js";
import { drainedBy } from "./drain.js";
import { fluidCostLine, setFluid } from "./initiative.js";
import { rollSave } from "./save.js";
import { registerVehicleDamage, vehicleCritical } from "./vehicle-damage.js";
import { vehicleCrewEffects } from "./vehicle-feats.js";

/**
 * Applying damage (p331–342). A hit is a list of per-shot totals with their
 * damage types, armor-piercing and whatever else the attack brings
 * (module/rules/hits.js). module/rules/hits.js works out what it does to an
 * agent or NPC as a plan, and this file applies the plan in one update:
 * - special characters (agents, special NPCs) lose vitality or wounds, build
 *   up stress and subdual, and make the saves big hits call for, as check
 *   cards the GM settles once the save stands;
 * - standard NPCs make their Damage save, and any other save, on the spot;
 * - vehicles make an item's Damage save and break or are destroyed.
 * The caller must be able to update the actor (the GM, or its owner).
 */

/**
 * @typedef {import("../rules/hits.js").Hit & {
 *   strength?: number, muscle?: boolean, reason?: string, source?: string, silent?: boolean, report?: HitReport,
 *   fromIncorporeal?: boolean, prompter?: string|null
 * }} Hit `strength` and `muscle` are for an item's save; `source` keys the fluid
 *   Initiative the hit costs; `silent` posts no report, and with `report` its lines and rolls go there instead, for the
 *   caller's own card; `fromIncorporeal`: an incorporeal attacker dealt it (p282); `prompter`: the uuid of the
 *   character who dealt it, whose Initiative Count the rounds of a condition it brings run to (p348).
 */

/**
 * @typedef {{lines: string[], rolls: Roll[], undo?: import("../rules/apply-hits.js").UndoEntry[]}} HitReport What a
 *   silent hit would have reported; with `undo`, what it changed, for the caller's card to take back (M152).
 */

/**
 * How an actor takes damage, as its data model says.
 * @param {Actor} actor
 * @returns {"special"|"standard"|"item"|null} Null for one that can't be hurt, such as an organization.
 */
export const targetKind = (actor) => actor?.system?.damageKind ?? null;

/**
 * Whether an actor takes damage as a character (a special or standard one), not as an item or not at all.
 * @param {Actor|null|undefined} actor
 * @returns {boolean}
 */
export const isCharacter = (actor) => ["special", "standard"].includes(targetKind(actor));

/**
 * What a hit needs to know about an agent or NPC.
 * @param {Actor} actor
 * @returns {import("../rules/hits.js").HitTarget}
 */
function hitTarget(actor) {
	const system = actor.system;
	return {
		statuses: [...actor.statuses],
		// The worn armor's own DR, which acid may get past (p335).
		combat: { ...system.combat, armorDr: system.loadout?.protection?.dr ?? null },
		scores: Object.fromEntries(Object.entries(system.attributes).map(([key, attribute]) => [key, attribute.value])),
		saves: Object.fromEntries(Object.entries(system.saves ?? {}).map(([key, save]) => [key, save.total])),
		construct: Boolean(system.construct),
		// A red man suit or crash rescue suit (p286–287).
		bruiseSpared: system.featEffects?.bruiseSpared ?? [],
		susceptible: system.susceptible ?? [],
		animal: Boolean(system.animal),
		vitality: system.vitality?.value,
		// Blood of Heroes' temporary vitality (p84; M94).
		tempVitality: system.vitality?.temp ?? 0,
		wounds: system.wounds?.value,
		woundsMax: system.wounds?.max,
		size: system.sizeCategory || system.size || "M",
		stress: system.stress,
		subdual: system.subdual,
		// The thresholds as abilities raise them (No Fear, Iron Will, p83; F-236).
		thresholds: { stress: system.stressThreshold, subdual: system.subdualThreshold },
		injuries: system.injuries ?? [],
		exposure: system.exposure,
		sceneDamage: system.sceneDamage,
		toughUsed: system.toughUsed,
		tough: system.tough,
		damageSave: system.damageSaveTotal,
		failedSaves: system.failedSaves ?? 0,
		// Campaign qualities (p408–410): mellow and tense, bulletproof and gritty. A Cool Customer's scene is mellow, or a
		// quarter if the campaign is (p70; M109).
		stressScale: stressScale(activeCampaign().stress, coolCustomerScene().mellow),
		massiveDamage: activeCampaign().massiveDamage,
		// Juggernaut and Must Complete the Mission (p68–69).
		lethalToSubdual: Boolean(system.featEffects?.lethalToSubdual),
		consciousAtZero: Boolean(system.featEffects?.consciousAtZero),
		// Death Ride: at the controls of something moving, only −Con wounds take the character down (p194).
		rideOn: system.featEffects?.rideOn ? (system.attributes?.con?.value ?? 0) : null,
		// Guts' Table of Ouch roll (p176).
		ouchDie: system.featEffects?.ouchDie || 20,
		// Firefighter Training: fire's stress at half (p208).
		halfStressFrom: system.featEffects?.halfStressFrom ?? []
	};
}

/**
 * The conditions a special character's vitality and wounds now bring, once they've been typed down on a sheet (p333;
 * F-021): fatigued with no vitality or wounds lost, unconscious at 0 wounds, dying below. Only added, as a hit adds them;
 * healing back up leaves fatigued and unconscious for a rest to end (p343–344), and ends dying at 0 wounds or more
 * (module/actions/recovery.js).
 * @param {Actor} actor
 * @returns {Promise<string[]>} The statuses added.
 */
export async function typedHealthConditions(actor) {
	const system = actor?.system;
	if (system?.damageKind !== "special" || !system.wounds || !system.vitality) return [];
	const due = woundConditions(healthConditions({ vitality: system.vitality.value, wounds: system.wounds.value, woundsMax: system.wounds.max, size: system.size ?? "M" }),
		{ held: actor.statuses, consciousAtZero: Boolean(system.featEffects?.consciousAtZero) });
	const added = [];
	for (const id of due) {
		if (actor.statuses.has(id)) continue;
		added.push(...(id === "fatigued" ? await gainConditionOn(actor, id) : (await addStatus(actor, id)) ? [id] : []));
	}
	return added;
}

/**
 * A roller for module/rules/hits.js that keeps its rolls for the report.
 * @returns {{roll: (formula: string) => Promise<number>, rolls: Roll[]}}
 */
function foundryDice() {
	const rolls = [];
	return {
		rolls,
		async roll(formula) {
			const roll = await new Roll(formula).evaluate();
			rolls.push(roll);
			return roll.total;
		}
	};
}

/**
 * Post a damage report: one hit's, or one for several silent hits gathered by their caller, such as a blast's standard
 * NPCs (M152), with what each changed for the GC's Undo.
 * @param {Actor|null} actor Who speaks it; null for the GC.
 * @param {object} report
 * @param {string} report.title
 * @param {string} [report.reason]
 * @param {string[]} report.lines
 * @param {Roll[]} [report.rolls]
 * @param {object|object[]|null} [report.undo] What the hit changed, or several hits.
 * @param {boolean} [report.settling] A damage card's apply still has steps to run on the report (settleReport).
 * @returns {Promise<ChatMessage|null>}
 */
export async function postHitReport(actor, { title, reason = "", lines, rolls = [], undo = null, settling = false }) {
	if (!lines.length) return null;
	const content = await renderCard("damage-report", { title, reason, lines });
	// What the hits changed, for the GC's Undo (M152; module/actions/hit-undo.js), with the words to draw it struck through.
	const entries = [undo].flat().filter(Boolean);
	const flags = entries.length ? { [UNDO_FLAG]: { entries, view: { title, reason, lines }, undone: false, ...(settling ? { settling: true } : {}) } } : undefined;
	return postCard(actor, content, { rolls, flags });
}

/**
 * Report what a hit did: posted, or for a silent hit kept in its caller's report, if it gave one.
 * @param {Actor} actor
 * @param {{title: string, reason?: string, lines: string[], rolls?: Roll[]}} entry
 * @param {{silent?: boolean, report?: HitReport|null}} hit
 */
async function tell(actor, entry, { silent = false, report = null } = {}) {
	if (!silent) return postHitReport(actor, entry);
	report?.lines.push(...entry.lines);
	report?.rolls.push(...(entry.rolls ?? []));
	if (entry.undo && report?.undo) report.undo.push(entry.undo);
	return null;
}

/**
 * Save the health and other fields a plan sets. They're absolute values worked out from the actor as it was, so a hit
 * writes them in its actor's queue (applyDamage).
 * @param {Actor} actor
 * @param {object} plan
 * @returns {Promise<{before: object, after: object}>} The fields as they were and as written, for an Undo (M152).
 */
async function writePlan(actor, plan) {
	const system = actor.system;
	const update = {};
	for (const [key, value] of Object.entries(plan.update)) {
		if (key === "vitality" || key === "wounds") Object.assign(update, system.healthUpdate(key, value));
		else if (key === "tempVitality") update["system.vitality.temp"] = value;
		// A construct's severe internal damage is permanent attribute damage (p449).
		else if (key === "internalDamage") {
			for (const attribute of value) {
				const path = `system.attributeDamage.${attribute}.permanent`;
				const permanent = update[path] ?? system._source.attributeDamage?.[attribute]?.permanent ?? 0;
				update[path] = permanent - CONSTRUCT_INTERNAL_DAMAGE.value;
			}
		} else update[`system.${key}`] = value;
	}
	// The stored values, not those effects change, so an Undo writes back what was stored.
	const snapshot = hitSnapshot(update, (path) => foundry.utils.getProperty(actor._source, path));
	if (!foundry.utils.isEmpty(update)) await actor.update(update);
	// As stored, once the data model has cleaned and clamped them, so a later read compares like with like.
	snapshot.after = hitSnapshot(snapshot.after, (path) => foundry.utils.getProperty(actor._source, path)).before;
	return snapshot;
}

/**
 * Each actor's queue of hits being planned and written (M149). A hit reads the actor, may wait on a question (Lifeline,
 * the limb), then writes absolute values; a second hit, or the round's bleeding, planned meanwhile would be
 * overwritten. Keyed by UUID.
 */
const hitQueue = keyedQueue();

/**
 * Run a task in an actor's hit queue.
 * @param {Actor} actor
 * @param {() => Promise<unknown>} task
 * @returns {Promise<unknown>}
 */
const inHitQueue = (actor, task) => hitQueue(actor.uuid, task);

/**
 * Apply a plan from module/rules/hits.js: one update for the actor's
 * numbers, then its conditions, fluid Initiative, a report and the saves it
 * calls for.
 * @param {Actor} actor
 * @param {import("../rules/hits.js").HitPlan} plan
 * @param {object} options
 * @param {string} options.title
 * @param {string} [options.reason]
 * @param {string} [options.source] Keys the fluid Initiative the plan costs.
 * @param {boolean} [options.silent=false]
 * @param {HitReport} [options.report] Where a silent plan's lines and rolls go.
 * @param {Roll[]} [options.rolls]
 */
async function applyPlan(actor, plan, { title, reason = "", source = foundry.utils.randomID(), silent = false, report = null, rolls = [], written = false, snapshot = null, settling = false, prompter = null }) {
	const fields = written ? snapshot : await writePlan(actor, plan);
	const held = new Set(actor.statuses);
	const removed = plan.remove.filter((id) => held.has(id));
	if (plan.remove.length) await removeStatuses(actor, plan.remove);

	const lines = plan.lines.map(localizeMessage);
	// Statuses that last as long go on together; the report already says how long timed ones last, by the statuses
	// asked for, so it names any suffered in their place (Must Complete the Mission, p69).
	const added = [];
	const byRounds = Map.groupBy(plan.add, (entry) => entry.rounds ?? 0);
	for (const [rounds, entries] of byRounds) {
		// A timed one runs to the count of whoever dealt the hit (p348).
		const ids = await addStatuses(actor, entries.map((entry) => entry.id), { rounds: rounds || undefined, prompter });
		if (!rounds) added.push(...ids);
		else lines.push(...swapLines(actor, entries.map((entry) => entry.id)));
	}
	for (const id of plan.gain) added.push(...(await gainConditionOn(actor, id)));
	for (const condition of added) lines.push(t("spycraft.damage.nowCondition", { condition: t(`spycraft.conditions.${condition}`) }));

	// The report gives the cost, so the owners get no notice of it; a silent hit's still needs one, unless its lines go on
	// the caller's card.
	const fluid = plan.fluid.length && (await setFluid(actor, `${source}.hurt`, plan.fluid, { quiet: !silent || Boolean(report) }));
	if (fluid) {
		const line = fluidCostLine(actor, plan.fluid);
		if (line) lines.push(line);
	}
	// What the hit changed, for the GC's Undo on its report (M152): the fields, the statuses it gave and took, its fluid
	// cost and, once rolled, its save cards.
	const undo = fields ? {
		actor: actor.uuid, name: actor.name, before: fields.before, after: fields.after,
		// Every status the plan gave, by the ids that went on (a swap's, Must Complete the Mission's), that wasn't held before.
		added: [...new Set([...added, ...plan.add.map((entry) => entry.id)])].filter((id) => !held.has(id) && actor.statuses.has(id)),
		removed, source, ...(fluid ? { fluid: `${source}.hurt` } : {}), saves: []
	} : null;
	const posted = await tell(actor, { title, reason, lines, rolls, undo, settling }, { silent, report });
	for (const request of plan.saves) {
		const card = await rollSave(actor, request.key, { ...request, reason: localizeMessage(request.reason) });
		if (card?.id && undo) undo.saves.push(card.id);
	}
	// The save cards came after the report, so they're added to its record now.
	if (posted && undo?.saves.length) await posted.setFlag(SYSTEM_ID, `${UNDO_FLAG}.entries`, [undo]);
	return posted?.id ?? null;
}

/**
 * What hears about the vitality and wounds a character loses to a hit, such as an interrupted Concentration check
 * (module/actions/concentration.js).
 * @type {Set<(actor: Actor, lost: {vitality: number, wounds: number}) => Promise<unknown>>}
 */
const DAMAGE_LISTENERS = new Set();

/**
 * Hear about the vitality and wounds characters lose to hits.
 * @param {(actor: Actor, lost: {vitality: number, wounds: number}) => Promise<unknown>} listener
 */
export function onDamaged(listener) {
	DAMAGE_LISTENERS.add(listener);
}

/**
 * What hears about every hit that lands on a character, with its damage types and amounts, such as the blasting caps
 * and susceptible explosives they carry (module/actions/explosives.js), and the vitality and wounds it cost them, such as
 * a sealed suit it breaches (module/actions/sealed.js).
 * @type {Set<(actor: Actor, hit: Hit, lost: {vitality: number, wounds: number}) => Promise<unknown>>}
 */
const HIT_LISTENERS = new Set();

/**
 * Hear about the hits that land on characters.
 * @param {(actor: Actor, hit: Hit, lost: {vitality: number, wounds: number}) => Promise<unknown>} listener
 */
export function onHitLanded(listener) {
	HIT_LISTENERS.add(listener);
}

/**
 * Ask which limb a broken or maimed limb is (Table 5.5, p334): the GC's call, made by whoever applies the hit.
 * @param {string} key The injury's Table of Ouch key.
 * @param {string} [title] The question's localization key: the GC's, or an attacker's own pick (limbChooser).
 * @returns {Promise<"arm"|"leg"|null>} Null when the dialog is closed, which leaves the limb unknown.
 */
async function chooseLimb(key, title = "spycraft.damage.limbTitle") {
	const { chooseOption } = await import("./check.js");
	const picked = await chooseOption({
		title: t(title, { injury: t(`spycraft.injuries.${key}`) }),
		options: LIMBS.map((limb) => ({ value: limb, label: t(`spycraft.damage.limbs.${limb}`) }))
	});
	return LIMBS.includes(picked) ? picked : null;
}

/** The query asking Snap!'s attacker which limb they break (p190; F-174). */
const LIMB_QUERY = `${SYSTEM_ID}.chooseLimb`;

/** How long the GC's Apply waits for that answer, in ms, before the limb is left unknown. */
const LIMB_TIMEOUT = 60_000;

/**
 * On the attacker's client: which limb Snap! breaks, "a limb of your choice" (p190; F-174).
 * @param {{key: string}} data
 * @returns {Promise<"arm"|"leg"|null>}
 */
const askLimb = ({ key }) => chooseLimb(key, "spycraft.damage.limbTitleYours");

/**
 * Who picks a named injury's limb: the attacker, where the rule says so (`limbBy`), asked on their player's client
 * (Snap!'s "a limb of your choice", p190; F-174), or else the GC, as the Table of Ouch has it (p334).
 * @param {{limbBy?: string}} consequence The save's consequence.
 * @param {string|null} prompter The attacker's uuid, from the save's consequence.
 * @returns {(key: string) => Promise<"arm"|"leg"|null>}
 */
function limbChooser(consequence, prompter) {
	const attacker = consequence.limbBy === "attacker" && prompter ? fromUuidSync(prompter) : null;
	if (!(attacker instanceof Actor)) return chooseLimb;
	return (key) => askAnswerer(attacker, LIMB_QUERY, askLimb, { key }, {
		timeout: LIMB_TIMEOUT, waiting: t("spycraft.damage.limbWaiting", { name: attacker.name }), fallback: null
	});
}

/** The query asking a Juggernaut's player how much of a hit to turn to subdual (p68; F-253). */
const JUGGERNAUT_QUERY = `${SYSTEM_ID}.juggernaut`;

/** How long a hit waits for that answer, in ms, before it goes on with none turned. */
const JUGGERNAUT_TIMEOUT = 60_000;

/**
 * On the player's client: how much of the hit Juggernaut turns to subdual, 0 to `most`, starting at all of it.
 * @param {{uuid: string, most: number}} data
 * @returns {Promise<number|null>}
 */
async function askJuggernaut({ uuid, most }) {
	const actor = fromUuidSync(uuid);
	const top = Math.max(0, Math.trunc(Number(most) || 0));
	if (!actor || !top) return null;
	const { askNumber } = await import("./check.js");
	return askNumber({
		title: t("spycraft.damage.juggernautTitle", { name: actor.name }), label: t("spycraft.damage.juggernautAsk", { most: top }),
		value: top, min: 0, max: top, icon: "fa-solid fa-shield-halved"
	});
}

/**
 * A hit's plan, worked out from the actor as it is and written, in the actor's hit queue (inHitQueue).
 * @param {Actor} actor
 * @param {"special"|"standard"} kind
 * @param {Hit} cut The hit, its dice cut.
 * @param {Hit} hit The hit as it was given.
 * @returns {Promise<{plan: object, before: {vitality: number, wounds: number}, dice: object, snapshot: {before: object, after: object}}>}
 */
async function planAndWrite(actor, kind, cut, hit) {
	const dice = foundryDice();
	const target = hitTarget(actor);
	// A special character's hit may stop at 0 with an Explorer's Lifeline, asked of their player as it's planned (p35).
	if (kind !== "standard" && !hit.silent) {
		const { lifelineAsker } = await import("./close-combat.js");
		const asker = lifelineAsker(actor);
		if (asker) target.lifeline = asker;
		// The GC picks the limb a broken or maimed limb is (Table 5.5, p334), asked as the injury is planned.
		target.chooseLimb = chooseLimb;
		// Juggernaut's share of the hit turned to subdual, asked of the character's player (p68; F-253).
		if (target.lethalToSubdual) target.juggernaut = (most) => askAnswerer(actor, JUGGERNAUT_QUERY, askJuggernaut, { uuid: actor.uuid, most }, {
			timeout: JUGGERNAUT_TIMEOUT, waiting: t("spycraft.damage.juggernautWaiting", { name: actor.name }), fallback: null
		});
	}
	const plan = kind === "standard" ? await planStandardHit(target, cut, dice) : await planSpecialHit(target, cut, dice);
	const before = { vitality: actor.system.vitality?.value ?? 0, wounds: actor.system.wounds?.value ?? 0 };
	const snapshot = await writePlan(actor, plan);
	return { plan, before, dice, snapshot };
}

/**
 * Apply a hit to an actor and report what happened.
 * @param {Actor} actor
 * @param {Hit} hit
 * @returns {Promise<boolean>} Whether the hit landed on a character, for what it leaves
 *   (module/actions/hazards.js): false for an item, or one who resisted it entirely.
 */
export async function applyDamage(actor, hit) {
	return (await applyReportedDamage(actor, hit)).landed;
}

/**
 * Apply a hit to an actor as applyDamage does, and say which report it posted, for what the caller adds to its undo
 * record (module/chat/damage-card.js applyTo; module/actions/hit-undo.js noteLingering).
 * @param {Actor} actor
 * @param {Hit} hit
 * @returns {Promise<{landed: boolean, reportId: string|null}>} `landed` as applyDamage's; `reportId`: the damage report
 *   posted for a hit that landed, null for a silent one or none.
 */
export async function applyReportedDamage(actor, hit) {
	const missed = { landed: false, reportId: null };
	const kind = targetKind(actor);
	if (!kind) {
		warn("spycraft.damage.cantBeHurt", { name: actor.name });
		return missed;
	}
	const title = t("spycraft.damage.reportTitle", { name: actor.name });
	if (kind === "item") {
		const { vehicleHit, ...report } = await damageItem(actor, hit, vehicleCrewEffects(actor));
		await tell(actor, { title, reason: hit.reason, ...report }, hit);
		if (vehicleHit) await vehicleCritical(actor, vehicleHit);
		return missed;
	}
	// Blockbuster: a player character's successful save for half resists it all; wire fu halves falling damage (p408, p410).
	const kept = campaignHit(activeCampaign(), hit, { player: actor.type === "agent", special: kind === "special" });
	if (!kept) {
		await tell(actor, { title, reason: hit.reason, lines: [t("spycraft.campaign.resistedEntirely", { name: actor.name })] }, hit);
		return missed;
	}
	// Incorporeal: physical damage passes through, and a fall sinks the character in instead (p281–282).
	const phased = incorporealHit(kept, { incorporeal: Boolean(actor.system.featEffects?.incorporeal), fromIncorporeal: Boolean(hit.fromIncorporeal) });
	if (phased.passed.length) {
		const types = phased.passed.map((type) => t(`spycraft.damageTypes.${type}`).toLocaleLowerCase(game.i18n.lang)).join(", ");
		const lines = [t("spycraft.gadgets.passesThrough", { name: actor.name, types })];
		if (phased.sunk) lines.push(t("spycraft.gadgets.sinksIn", { name: actor.name, feet: phased.sunk }));
		await tell(actor, { title, reason: hit.reason, lines }, hit);
	}
	const landed = phased.hit;
	if (!landed) return missed;
	// Fall Guy and Spider Mastery take points off each die of collision or falling damage (p83, p198).
	const cut = cutHit(landed, ownDamageCuts(actor.system.featEffects));
	// Read, planned and written in the actor's queue, so a hit planned meanwhile doesn't overwrite this one (M149).
	const { plan, before, dice, snapshot } = await inHitQueue(actor, () => planAndWrite(actor, kind, cut, hit));
	const reportId = await applyPlan(actor, plan, {
		title, reason: hit.reason, source: hit.source, silent: hit.silent, report: hit.report, rolls: dice.rolls, written: true, snapshot,
		settling: Boolean(hit.settling), prompter: hit.prompter ?? null
	});
	const lost = {
		vitality: Math.max(0, before.vitality - (actor.system.vitality?.value ?? 0)),
		wounds: Math.max(0, before.wounds - (actor.system.wounds?.value ?? 0)),
		// A standard character's closest lethal Damage save made, for a contaminated weapon (p337; M117).
		...(Number.isFinite(plan.savedBy) ? { savedBy: plan.savedBy } : {})
	};
	// The damage is dealt already: one listener failing mustn't stop the rest, nor its caller.
	for (const listener of HIT_LISTENERS) {
		try {
			await listener(actor, landed, lost);
		} catch (error) {
			console.error(error);
		}
	}
	if (lost.vitality || lost.wounds) {
		for (const listener of DAMAGE_LISTENERS) {
			try {
				await listener(actor, lost);
			} catch (error) {
				console.error(error);
			}
		}
	}
	return { landed: true, reportId };
}

/**
 * A vehicle (or other item) takes a hit: a Damage save per shot against 10 +
 * half its damage, which doesn't linger; failures break it and then destroy
 * it by Size (p226, p289). A critical hit doubles the failures. On a vehicle,
 * a critical hit that makes it fail rolls on Table 4.72, and a vehicle Called
 * Shot picks the result instead, its failed saves then counting for nothing
 * else (p291–292, module/actions/vehicle-damage.js).
 * @param {Actor} actor
 * @param {Hit} hit
 * @param {{save: number, cuts: import("../rules/hits.js").DamageCuts}} crew What a vehicle's crew's feats do to it: a
 *   Damage save bonus, collision damage cut a die and falling damage halved (Demolition Derby, Get Radical!, p194).
 * @returns {Promise<{lines: string[], rolls: Roll[], vehicleHit: object|null}>} `vehicleHit` is
 *   vehicleCritical's input, for a Table 4.72 result to follow the report.
 */
async function damageItem(actor, hit, crew) {
	const system = actor.system;
	const types = (hit.types?.length ? hit.types : ["lethal"])
		// Electrical damage harms only what's repaired with Electronics (p338; M150), which no vehicle is.
		.filter((type) => DAMAGE_KINDS[type]?.track === "health" || (type === "electric" && shockedItem(actor)));
	const size = system.sizeCategory ?? "";
	const saveBonus = (system.save ?? 0) + qualitySaveBonus(system.qualityList, size) + crew.save;
	const bonus = itemSaveBonus({ bonus: saveBonus, ap: hit.ap, muscle: hit.muscle, strength: hit.strength });
	const vehicle = actor.type === "vehicle";
	let failures = 0;
	let criticalFailures = 0;
	const lines = [];
	const rolls = [];
	// Reactive armor answers a tactical weapon's HE or HEAT warhead with 2d10 DR/— a hit (p296).
	const reactive = vehicle && hit.warhead && hasQuality(system.qualityList, "RAR");
	for (const [index, raw] of cutHit(hit, crew.cuts).amounts.entries()) {
		let amount = shotAmount(raw, hit.half);
		if (reactive) {
			const armor = await new Roll(REACTIVE_ARMOR_DR).evaluate();
			rolls.push(armor);
			lines.push(t("spycraft.vehicle.reactiveArmor", { dr: armor.total }));
			amount = Math.max(0, amount - armor.total);
		}
		for (const type of types) {
			// Flammable: fire damage doubled, and its save at −5 (p295).
			const flammable = vehicle ? flammableFire(system.qualityList, type) : { scale: 1, save: 0 };
			const reduction = reduceDamage({ amount: amount * flammable.scale, type, ap: hit.ap, character: false });
			if (!reduction.amount) continue;
			const dc = damageSaveDc(reduction.amount);
			const roll = await new Roll(`1d20 + ${bonus + flammable.save}`).evaluate();
			rolls.push(roll);
			const critical = index === 0 && (hit.criticalDice ?? 0) > 0;
			const failed = itemFailedSaves({ dc, result: roll.total, blast: hit.blast, critical });
			failures += failed;
			if (critical) criticalFailures += failed;
			lines.push(t("spycraft.damage.itemSaveLine", { amount: reduction.amount, result: roll.total, dc, failures: failed }));
		}
	}
	// A vehicle Called Shot's failed saves only pick the Vehicle Damage result (p292).
	const called = vehicle && hit.calledShot && failures > 0;
	if (called) lines.push(t("spycraft.damage.vehicleCalledShot", { count: failures }));
	const total = system.failedSaves + (called ? 0 : failures);
	// Any critical hit a vehicle suffers is counted until it's repaired: the first costs it hot, the second luxury (p296; M121).
	const struck = vehicle && (hit.criticalDice ?? 0) > 0;
	const lostBefore = struck ? system.lostQualities ?? [] : [];
	await actor.update({ "system.failedSaves": total, ...(struck ? { "system.criticalsTaken": (system.criticalsTaken ?? 0) + 1 } : {}) });
	const condition = itemCondition(total, size);
	if (condition !== "intact") lines.push(t(`spycraft.damage.item.${condition}`));
	for (const code of struck ? (actor.system.lostQualities ?? []).filter((entry) => !lostBefore.includes(entry)) : []) {
		lines.push(t("spycraft.vehicle.qualityLost", { name: actor.name, quality: t(`spycraft.vehicleQualities.${code}.name`) }));
	}
	const vehicleHit = vehicle && (called || criticalFailures > 0) ? {
		failures: called ? failures : criticalFailures, called, hit,
		damage: shotAmount(hit.amounts[0] ?? 0, hit.half), saveBonus
	} : null;
	return { lines, rolls, vehicleHit };
}

/**
 * What making or failing a save against an NPC's captivating, fearsome or
 * horrific quality does (p448–450): the condition on a failure; on a success,
 * stress, or for captivating a lost half action and immunity to that NPC's
 * captivating for the mission, recorded on the NPC.
 * @param {ChatMessage} message
 * @param {Actor} actor
 * @param {{quality: string, npc: string, name: string}} consequence
 * @param {boolean} success
 * @param {string[]} lines Changed in place.
 */
async function resolvePresence(message, actor, consequence, success, lines) {
	const def = PRESENCE_QUALITIES[consequence.quality];
	if (!def) return;
	if (!success) {
		// Fixated is fixed on the NPC that brought it, and fear knows its source (p343–344, p448–449).
		const added = await gainConditionOn(actor, def.failure, ["fixated", "frightened"].includes(def.failure) && consequence.npc ? { flags: { source: consequence.npc } } : {});
		for (const condition of added) lines.push(t("spycraft.damage.nowCondition", { condition: t(`spycraft.conditions.${condition}`) }));
		return;
	}
	if (def.success.stress) {
		const roll = await new Roll(def.success.stress).evaluate();
		await applyDamage(actor, { amounts: [roll.total], types: ["stress"], reason: consequence.name ?? "", source: message.id });
	}
	if (def.success.halfAction) lines.push(t("spycraft.npc.presence.halfAction", { name: actor.name }));
	const npc = def.success.immune ? fromUuidSync(consequence.npc) : null;
	if (npc?.type === "npc") {
		const records = (npc.system._source.presence ?? []).map((record) => (record.actor === actor.id && record.quality === consequence.quality
			? { ...record, resisted: true } : record));
		await npc.update({ "system.presence": records });
	}
}

/**
 * What a save's result carries out, from a save card or a save rolled on the spot (runSaveConsequence).
 * @typedef {object} SaveContext
 * @property {boolean} success Whether the save was made: a handler runs on a success only for `consequence.onSuccess`.
 * @property {number} margin How far it fell short, at least 1.
 * @property {number|null} [result] The save's total, for a line that gives it against the DC (F-182).
 * @property {number|null} [dc] The save's DC.
 * @property {ChatMessage|null} message The save's card; null for a save rolled on the spot.
 * @property {string[]} lines For the report.
 * @property {Roll[]} rolls Rolls the handler makes, for the report.
 */

/**
 * What failing a save does, for consequences other modules add.
 * @type {Map<string, (actor: Actor, consequence: object, context: SaveContext) => Promise<void>>}
 */
const SAVE_CONSEQUENCES = new Map();

/**
 * Add a consequence the save card's "Apply" button carries out, as does a standard NPC's save rolled on the spot
 * (module/actions/hazards.js hazardSave).
 * @param {string} type
 * @param {(actor: Actor, consequence: object, context: SaveContext) => Promise<void>} handler
 *   Rolls it makes go in `rolls`, for the report. A caller may add more to the context for its own handler.
 */
export function registerSaveConsequence(type, handler) {
	SAVE_CONSEQUENCES.set(type, handler);
}

/**
 * Carry out a registered consequence (registerSaveConsequence) for a save rolled without a card: on a failure, or on a
 * success where making the save does something too, as saveResolvable reads a card. The consequences resolveSave
 * handles itself (presence, ouch, knockout and the like) aren't registered, so they don't run here.
 * @param {Actor} actor
 * @param {object|null} consequence
 * @param {Omit<SaveContext, "message"> & Record<string, unknown>} context
 * @returns {Promise<boolean>} Whether a handler ran.
 */
export async function runSaveConsequence(actor, consequence, context) {
	const handler = SAVE_CONSEQUENCES.get(consequence?.type);
	if (!handler || (context.success && !consequence.onSuccess)) return false;
	await handler(actor, consequence, { message: null, ...context });
	return true;
}

/**
 * Apply what a save's result does (the save card's "Apply" button, GM only):
 * a failure's consequence, or a success's where making the save does
 * something too.
 * @param {ChatMessage} message
 * @param {object} state The check card's state.
 */
async function resolveSave(message, state) {
	const actor = fromUuidSync(state.actor);
	const outcome = cardOutcome(state);
	if (!actor || !saveResolvable(state, outcome)) return;
	const consequence = state.save.consequence;
	// Whose action forced the save: a timed condition failing it brings runs to that character's count (p348).
	const prompter = consequence.prompter ?? consequence.attacker ?? null;
	const margin = Math.max(1, (state.dc ?? 0) - outcome.result);
	const lines = [];
	const rolls = [];
	switch (consequence.type) {
		case "presence":
			await resolvePresence(message, actor, consequence, outcome.success === true, lines);
			break;
		case "ouch": {
			// A critical injury, and for a severe one wounds at −9 and the dying that brings (p333).
			const dice = foundryDice();
			const plan = await planInjury({ ...hitTarget(actor), chooseLimb }, consequence, dice);
			await applyPlan(actor, plan, { title: t("spycraft.damage.injuryTitle", { name: actor.name }), rolls: dice.rolls, prompter });
			break;
		}
		case "injury": {
			// A named critical injury, with no Table of Ouch roll (Snap!'s broken limb, p190; F-174): the limb is the
			// attacker's choice, asked of their player.
			const dice = foundryDice();
			const plan = await planNamedInjury({ ...hitTarget(actor), chooseLimb: limbChooser(consequence, prompter) }, consequence.key, dice, { standard: targetKind(actor) !== "special" });
			await applyPlan(actor, plan, { title: t("spycraft.damage.injuryTitle", { name: actor.name }), rolls: dice.rolls, prompter });
			break;
		}
		case "fatal":
			// A fatal attack drops a special character to −9 wounds, dying; a standard NPC is simply dying (p69).
			if (targetKind(actor) === "special") await applyPlan(actor, planFatal(hitTarget(actor)), { title: actor.name });
			else lines.push(...(await addStatuses(actor, ["dying"])).map((id) => t("spycraft.damage.nowCondition", { condition: t(`spycraft.conditions.${id}`) })));
			break;
		case "knockout": {
			const time = knockoutTime(SUBDUAL_THRESHOLDS.find((row) => row.knockout === consequence.knockout), state.dc, outcome.result);
			await addStatus(actor, "unconscious", { rounds: time.unit === "round" ? time.count : undefined, prompter });
			lines.push(t("spycraft.damage.knockedOut", { count: time.count, unit: t(`spycraft.time.${time.unit}`) }));
			if (consequence.fatigue) await gainConditionOn(actor, "fatigued");
			// Cold costs a point of temporary Con, heat one of Str (p336, p339).
			if (EXPOSURE[consequence.exposure]) {
				lines.push(...(await damageAttribute(actor, { attribute: EXPOSURE[consequence.exposure].attribute, amount: 1 })));
			}
			if (consequence.electric) {
				await addStatus(actor, "nauseated", { rounds: (await new Roll("1d6").evaluate()).total, prompter });
				await setFluid(actor, `${message.id}.electric`, [{ event: "electrical", value: electricalFluid(consequence.electric) }]);
			}
			break;
		}
		case "shaken":
			// Table 5.8's last row drains a level each time, the status held already or not (p341–342).
			if (!(await drainedBy(actor, consequence.condition))) await gainConditionOn(actor, consequence.condition);
			lines.push(t("spycraft.damage.nowCondition", { condition: t(`spycraft.conditions.${consequence.condition}`) }));
			break;
		case "takedown":
			await gainConditionOn(actor, "sprawled");
			break;
		case "bleed":
			await gainConditionOn(actor, "bleeding");
			break;
		case "attribute":
			// Attribute damage, such as long exposure's permanent point (p336, p339), or electrical nerve damage (p338).
			lines.push(...(await damageAttribute(actor, consequence)));
			break;
		case "condition": {
			// A condition for the rounds rolled, such as electrical damage's 2d6 rounds of paralysis (p338).
			const rounds = consequence.rounds ? (await new Roll(String(consequence.rounds)).evaluate()) : null;
			if (rounds) rolls.push(rounds);
			const added = await gainConditionOn(actor, consequence.condition, rounds ? { rounds: rounds.total, prompter } : undefined);
			for (const id of added ?? []) {
				const condition = t(`spycraft.conditions.${id}`);
				lines.push(rounds ? t("spycraft.damage.nowConditionRounds", { condition, rounds: rounds.total }) : t("spycraft.damage.nowCondition", { condition }));
			}
			break;
		}
		case "coverFire":
			// −4 with attacks and skills for a round; failing by 5 or more opens a final attack (p358).
			// Until the shooter's count comes round again (p348, p358): the consequence names the shooter.
			await addStatus(actor, "suppressed", { rounds: 1, prompter });
			lines.push(t("spycraft.damage.nowCondition", { condition: t("spycraft.conditions.suppressed") }));
			if (margin >= COVER_FIRE.failBy) lines.push(t("spycraft.attack.coverFireFinal", { name: consequence.name ?? "" }));
			break;
		case "stun":
		case "blind": {
			// Stunned and deafened by bang, or blinded by flash, and 1d4 stress (p336, p340).
			const dice = foundryDice();
			const plan = await planDazzle(hitTarget(actor), consequence.type, margin, dice);
			await applyPlan(actor, plan, { title: actor.name, rolls: dice.rolls, prompter });
			break;
		}
		default:
			// Consequences other modules add, such as area effects' (module/actions/area.js, hazards.js).
			await SAVE_CONSEQUENCES.get(consequence.type)?.(actor, consequence, { success: outcome.success === true, margin, result: outcome.result, dc: state.dc ?? null, message, lines, rolls });
	}
	await commitCheckChange(message, { type: "resolve" });
	await postHitReport(actor, { title: actor.name, lines, rolls });
}

/** Called during init. */
export function registerDamage() {
	CONFIG.queries[JUGGERNAUT_QUERY] = askJuggernaut;
	CONFIG.queries[LIMB_QUERY] = askLimb;
	registerCardAction("resolve", {
		icon: "fa-solid fa-gavel",
		label: (state) => t("spycraft.save.apply", { consequence: consequenceLabel(state.save.consequence) }),
		run: resolveSave
	});
	registerVehicleDamage();
}
