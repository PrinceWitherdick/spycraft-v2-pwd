import { GEAR_TYPES } from "../config.js";
import { signed, t, warn } from "../i18n.js";
import { succeeded } from "../rules/check-card.js";
import { MISSION_SOURCES } from "../rules/gear.js";
import { NPC_QUALITIES, qualityRestriction } from "../rules/npc-qualities.js";
import {
	CIVILIANS, COMPANIONS, CREW_MEMBER, DETENTION, LODGING_NAME, PHONE_DUMP_SHIELD, PHONE_TRACE, RECONNAISSANCE, SUPPORT_KINDS, TRANSLATOR_FOCUSES,
	UNMARKED_WANTED, WORK_GROUPS, civilianCount, companionTier, crewVehicleFor, detention, lodgingNameCheck, skeletonCrew, smuggles, supportVariant,
	traceArea, traceComputer, traceSeconds, trainedAnimalChoice, trainedAnimalXp, unmarkedCovers, workGroupResult
} from "../rules/resource-picks.js";
import { BLOWN_FLAG } from "../rules/identities.js";
import { TIME_UNITS } from "../rules/time.js";
import { caliberNumeral } from "../rules/wealth.js";
import { SYSTEM_ID, packId } from "../system-id.js";
import { registerGearPlay } from "../sheets/gear-play.js";
import { playerAgents, spendGcDice } from "./action-dice.js";
import { askFields, chooseItem, chooseOption, registerCheckSituation, rollSkillCheck } from "./check.js";
import { postResult, registerResult } from "./check-results.js";
import { durationLabel } from "./conflict.js";
import { askOrRun } from "../queries.js";
import { mayBoard, sendFor, sentBy } from "./companions.js";
import { runningComputers } from "./electronics.js";
import { actingActor, actorsInPlay, targetedActor } from "./scene.js";
import { vehicleAboard } from "./vehicle-qualities.js";
import { boardVehicle } from "./vehicles.js";
import { wholeNumber } from "../rules/modifiers.js";
import { deletionUpdate } from "../foundry-compat.js";

/**
 * The resource picks M28 left as text, in play (module/rules/resource-picks.js, p283–285), and a vehicle's skeleton
 * crew (p291), from the gear sheet's "In play" part:
 * - a Trained Animal, Civilians, Bodies, a Translator, Medical Assistance and a Manhunt send for their NPCs
 *   (module/actions/companions.js);
 * - Hospitalization admits a character, who heals at least at double the natural rate while there (module/actions/rest.js);
 * - a Work Group delivers a result taken 20; Smuggling says whether an item gets across; an Unmarked Weapon strips one
 *   weapon's marks;
 * - Reconnaissance rolls Search/Perception from the photographs at their penalty; a Phone Line Trace rolls its
 *   Investigation checks and narrows the call down; the GC may shield a Cell Phone Dump's target for 2 action dice,
 *   which gives the pick back;
 * - an owned vehicle calls its skeleton crew of Tier I vehicle crew members;
 * - M120: Detention holds a named prisoner for its days (p288), and a Lodging's false name may be checked by the GC
 *   unless a cover identity is put up for it (p285).
 */

/** Flags: an agent in hospital, a trace's successes, the weapon an Unmarked Weapon stripped, and that weapon's mark. */
const HOSPITAL_FLAG = "hospital";
const TRACE_FLAG = "phoneTrace";
export const UNMARKED_FLAG = "unmarked";
/** M120: who a Detention pick holds and since when, and the cover identity put up for a lodging. */
const DETAINED_FLAG = "detained";
const LODGING_COVER_FLAG = "lodgingCover";

/** @param {Actor} actor @returns {{resource: string, variant: string}|null} The hospital stay a character is on. */
export const hospitalStay = (actor) => actor?.getFlag?.(SYSTEM_ID, HOSPITAL_FLAG) ?? null;

/** @param {Item} item @returns {string} The pick's kind, from its name or as entered. */
const kindOf = (item) => (SUPPORT_KINDS.includes(item?.system?.pickKind) ? item.system.pickKind : "");

/** @param {Item} item @returns {boolean} Whether the pick was bought with Reputation or Net Worth. */
const boughtWithStanding = (item) => item.system.pick?.source === "reputation" || Boolean(String(item.system.reputation ?? "").trim());

/* -------------------------------------------- */
/*  The people a pick sends                      */
/* -------------------------------------------- */

/**
 * The sample animals a Trained Animal resource may bring (p283): worth no more than 10 XP a point of its Power
 * Rating. Read from the compendium, which prepares each one's XP reward.
 * @param {number} power
 * @returns {Promise<{uuid: string, name: string, xp: number, trained: number}[]>}
 */
async function animalChoices(power) {
	const pack = game.packs.get(packId("npcs"));
	if (!pack) return [];
	const index = await pack.getIndex({ fields: ["system.category"] });
	const ids = index.filter((entry) => entry.type === "npc" && entry.system?.category === "animal").map((entry) => entry._id);
	const animals = ids.length ? await pack.getDocuments({ _id__in: ids }) : [];
	return animals.map((actor) => ({ uuid: actor.uuid, name: actor.name, xp: actor.system.xp?.total ?? 0, trained: actor.system.trained ?? 0, actor }))
		.filter((entry) => trainedAnimalChoice(entry, power).allowed)
		.sort((a, b) => a.name.localeCompare(b.name, game.i18n.lang));
}

/**
 * The trained qualities an animal may still learn (p447–453).
 * @param {Actor} animal
 * @returns {string[]}
 */
function learnable(animal) {
	const has = new Set(animal.system.qualities.map((entry) => entry.key));
	return Object.entries(NPC_QUALITIES)
		.filter(([key, def]) => def.trained && !def.derived && !has.has(key) && !qualityRestriction(key, { category: "animal", group: true, keys: has }))
		.map(([key]) => key);
}

/**
 * Bring a Trained Animal (p283): one of the sample animals within the resource's XP, trained, with the owner as its
 * trainer. One that isn't trained takes a trained quality, and the owner then keeps it within the limit by hand.
 * @param {Item} item
 */
async function bringAnimal(item) {
	const actor = item.parent;
	const power = item.system.powerValue ?? 0;
	const choices = await animalChoices(power);
	if (!choices.length) return warn("spycraft.support.noAnimals", { xp: trainedAnimalXp(power) });
	const uuid = await chooseOption({
		title: item.name, label: t("spycraft.support.animal"),
		hint: t("spycraft.support.animalHint", { xp: trainedAnimalXp(power) }),
		options: choices.map((entry) => ({ value: entry.uuid, label: t("spycraft.support.animalOption", { name: entry.name, xp: entry.xp }) }))
	});
	const chosen = choices.find((entry) => entry.uuid === uuid);
	if (!chosen) return null;
	const qualities = foundry.utils.deepClone(chosen.actor.system._source.qualities);
	const lines = [];
	if (!chosen.trained) {
		const options = learnable(chosen.actor).map((key) => ({ value: key, label: t(`spycraft.npc.qualityNames.${key}`) }));
		const key = await chooseOption({ title: chosen.name, label: t("spycraft.support.trainedQuality"), hint: t("spycraft.support.trainedHint"), options });
		if (!key) return null;
		qualities.push({ key, rank: 1, choice: NPC_QUALITIES[key].choice === "seekTarget" ? "people" : "", lost: false });
		lines.push(t("spycraft.support.learned", { name: chosen.name, quality: t(`spycraft.npc.qualityNames.${key}`), xp: trainedAnimalXp(power) }));
	}
	const animal = await sendFor({
		kind: "trainedAnimal", resource: item.uuid, npc: chosen.uuid, lasts: COMPANIONS.trainedAnimal.lasts, owner: actor.uuid,
		system: { qualities, trainer: actor.id }
	});
	if (!animal) return null;
	await postResult(actor, item.name, [t("spycraft.support.animalCame", { name: animal.name, owner: actor.name }), ...lines]);
	return animal;
}

/**
 * Send for one of the people a pick gives (p283–285): civilians, a body double or clone, a translator, a doctor or a
 * manhunt's detective.
 * @param {Item} item
 */
async function sendForPeople(item) {
	const actor = item.parent;
	const kind = kindOf(item);
	const def = COMPANIONS[kind];
	if (!def) return null;
	const variant = supportVariant(kind, item.name);
	const tier = companionTier(kind, { caliber: item.system.caliber, power: item.system.powerValue ?? 0 });
	const request = { kind, resource: item.uuid, npc: def.npc, tier, lasts: def.lasts, leavesHurt: def.leavesHurt, owner: actor.uuid };
	const lines = [];
	const rolls = [];
	if (kind === "bodies") {
		// A corpse is only a body (p283).
		if (variant === "corpse") return postResult(actor, item.name, [t("spycraft.support.corpse")]);
		const target = targetedActor();
		if (!target) return warn("spycraft.support.bodyTarget");
		request.name = t(`spycraft.support.bodyNames.${variant}`, { name: target.name });
		// A clone has its original's attributes; a body double only looks like them (p283).
		if (variant === "clone") {
			request.system = { attributes: Object.fromEntries(Object.entries(target.system.attributes ?? {}).map(([key, value]) => [key, { base: value.value ?? value.base ?? 10 }])) };
		}
		lines.push(t(`spycraft.support.bodyLines.${variant}`, { name: target.name }));
	} else if (kind === "civilians") {
		const roll = await new Roll(CIVILIANS[variant].dice).evaluate();
		rolls.push(roll);
		request.crowd = civilianCount(variant, roll.total);
		request.name = t("spycraft.support.civiliansName", { count: request.crowd });
		lines.push(t("spycraft.support.civiliansLine", { count: request.crowd, xp: CIVILIANS.maxXp }));
	} else if (kind === "translator") {
		const form = await askFields({
			title: item.name, hint: t("spycraft.support.translatorHint", { count: TRANSLATOR_FOCUSES }),
			fields: Array.from({ length: TRANSLATOR_FOCUSES }, (_, index) => ({ name: `focus${index}`, label: t("spycraft.support.cultureFocus", { number: index + 1 }), text: true, value: "" }))
		});
		if (!form) return null;
		const focuses = Array.from({ length: TRANSLATOR_FOCUSES }, (_, index) => String(form[`focus${index}`] ?? "").trim()).filter(Boolean);
		// The academic's Competence is VII (p455); each Cultures focus is a skilled entry at it.
		request.system = { skilled: [{ skill: "science", grade: 10, focus: "" }, ...focuses.map((focus) => ({ skill: "cultures", grade: 7, focus }))] };
		lines.push(t("spycraft.support.translatorLine", { focuses: focuses.join(", ") || "—" }));
	} else if (kind === "medicalAssistance") {
		lines.push(t("spycraft.support.doctorLine", { tier: caliberNumeral(tier) }));
	} else if (kind === "manhunt") {
		lines.push(t("spycraft.support.detectiveLine", { tier: caliberNumeral(tier) }));
	}
	const companion = await sendFor(request);
	if (!companion) return null;
	await postResult(actor, item.name, [t("spycraft.support.came", { name: companion.name }), ...lines], rolls);
	return companion;
}

/* -------------------------------------------- */
/*  Hospitalization                              */
/* -------------------------------------------- */

/**
 * Admit a character to hospital (p284): the owner, or another agent of the team. While there they heal at least at
 * double the natural rate. Admitting again moves the stay to them.
 * @param {Item} item
 */
async function admit(item) {
	const actor = item.parent;
	const team = [...new Set([actor, ...playerAgents()])].filter((agent) => agent.isOwner && agent.type === "agent");
	const patient = team.length === 1 ? team[0] : game.actors.get(await chooseOption({
		title: item.name, label: t("spycraft.support.patient"), options: team.map((agent) => ({ value: agent.id, label: agent.name }))
	}));
	if (!patient) return null;
	for (const other of game.actors.filter((agent) => hospitalStay(agent)?.resource === item.uuid && agent !== patient)) {
		if (other.isOwner) await other.unsetFlag(SYSTEM_ID, HOSPITAL_FLAG);
	}
	const variant = supportVariant("hospitalization", item.name);
	await patient.setFlag(SYSTEM_ID, HOSPITAL_FLAG, { resource: item.uuid, variant });
	await postResult(actor, item.name, [t("spycraft.support.admitted", { name: patient.name }), t(`spycraft.support.hospitals.${variant}`)]);
	return patient;
}

/** Discharge whoever the pick put in hospital. @param {Item} item */
async function discharge(item) {
	for (const patient of game.actors.filter((agent) => hospitalStay(agent)?.resource === item.uuid && agent.isOwner)) {
		await patient.unsetFlag(SYSTEM_ID, HOSPITAL_FLAG);
		await postResult(item.parent, item.name, [t("spycraft.support.discharged", { name: patient.name })]);
	}
}

/* -------------------------------------------- */
/*  Work Group, Smuggling and Unmarked Weapon    */
/* -------------------------------------------- */

/**
 * Put a Work Group to work (p285): the group's kind and skill, then the result of one successful check taken 20,
 * delivered in twice the usual time once the characters hand over what it needs halfway.
 * @param {Item} item
 */
async function putToWork(item) {
	const actor = item.parent;
	const options = Object.entries(WORK_GROUPS).flatMap(([key, group]) => group.skills.map((skill) => ({
		value: `${key}.${skill}`,
		label: t("spycraft.support.workGroupOption", {
			group: t(`spycraft.support.workGroups.${key}`), skill: `${t(`spycraft.skills.${skill}`)}${group.focus ? ` (${group.focus})` : ""}`
		})
	})));
	const choice = await chooseOption({ title: item.name, label: t("spycraft.support.workGroup"), options });
	if (!choice) return null;
	const [key, skill] = choice.split(".");
	const { bonus, result, timeScale } = workGroupResult(item.system.powerValue ?? 0);
	const group = WORK_GROUPS[key];
	return postResult(actor, item.name, [
		t("spycraft.support.workGroupResult", {
			group: t(`spycraft.support.workGroups.${key}`), skill: `${t(`spycraft.skills.${skill}`)}${group.focus ? ` (${group.focus})` : ""}`,
			result, bonus: signed(bonus)
		}),
		t("spycraft.support.workGroupTime", { scale: timeScale })
	]);
}

/**
 * Smuggle an item across a border or checkpoint (p285): one item of the pick's Caliber or less, a Restricted one
 * counting a Caliber higher, so a Restricted Caliber V item needs the pick bought with Reputation or Net Worth.
 * @param {Item} item
 */
async function smuggle(item) {
	const actor = item.parent;
	const goods = actor.items.filter((other) => GEAR_TYPES.includes(other.type) && other !== item);
	if (!goods.length) return warn("spycraft.support.nothingToSmuggle", { name: actor.name });
	const chosen = await chooseItem({ title: item.name, label: t("spycraft.support.smuggled"), items: goods, actor });
	if (!chosen) return null;
	const { allowed, counts, limit } = smuggles({
		caliber: item.system.caliber, bought: boughtWithStanding(item), itemCaliber: chosen.system.caliber, restricted: Boolean(chosen.system.restricted)
	});
	return postResult(actor, item.name, [t(allowed ? "spycraft.support.smuggles" : "spycraft.support.cantSmuggle", {
		item: chosen.name, counts: caliberNumeral(Math.min(5, counts)), limit: caliberNumeral(Math.min(5, limit)),
		restricted: chosen.system.restricted ? t("spycraft.support.restrictedNote") : ""
	})]);
}

/**
 * Strip a weapon of its marks (p285): one the pick covers. No check recovers what the marks said, and a Wanted event
 * its use sets off costs the GC 1 more action die.
 * @param {Item} item
 */
async function unmark(item) {
	const actor = item.parent;
	const variant = supportVariant("unmarkedWeapon", item.name);
	const weapons = actor.items.filter((other) => other.type === "weapon" && unmarkedCovers(variant, other.system.category));
	if (!weapons.length) return warn("spycraft.support.noWeaponCovered", { item: item.name });
	const weapon = await chooseItem({ title: item.name, label: t("spycraft.support.weapon"), items: weapons, actor });
	if (!weapon) return null;
	const previous = actor.items.get(item.getFlag(SYSTEM_ID, UNMARKED_FLAG));
	const flag = `flags.${SYSTEM_ID}.${UNMARKED_FLAG}`;
	await actor.updateEmbeddedDocuments("Item", [
		...(previous && previous !== weapon ? [{ _id: previous.id, ...deletionUpdate(flag) }] : []),
		{ _id: weapon.id, [flag]: item.uuid },
		{ _id: item.id, [flag]: weapon.id }
	]);
	return postResult(actor, item.name, [t("spycraft.support.unmarked", { weapon: weapon.name, dice: UNMARKED_WANTED })]);
}

/* -------------------------------------------- */
/*  Reconnaissance and Phone Line Trace          */
/* -------------------------------------------- */

/**
 * Study Reconnaissance photographs (p284): a Search/Perception check as if at the place, at the photographs' penalty.
 * @param {Item} item
 */
function studyPhotographs(item) {
	const variant = supportVariant("reconnaissance", item.name);
	return rollSkillCheck(item.parent, "search", {
		check: "perception",
		cardExtra: { recon: { variant, penalty: RECONNAISSANCE[variant].penalty, item: item.name } }
	});
}

/**
 * Make one of a Phone Line Trace's checks (p284): Investigation (Int) at DC 20 on a computer of at least the pick's
 * Caliber in Power Rating, with the line held open for the time the Caliber sets. A success narrows the call down.
 * @param {Item} item
 */
async function traceCall(item) {
	const actor = item.parent;
	const caliber = item.system.caliber || 3;
	const successes = item.getFlag(SYSTEM_ID, TRACE_FLAG) ?? 0;
	if (successes >= PHONE_TRACE.checks) return warn("spycraft.support.traced", { area: t(`spycraft.support.traceAreas.${traceArea(successes)}`) });
	const computers = runningComputers(actor).filter((other) => traceComputer(other.system.powerValue, caliber));
	if (!computers.length) return warn("spycraft.support.traceComputer", { caliber });
	const computer = await chooseItem({ title: item.name, label: t("spycraft.electronics.computer"), items: computers, actor });
	if (!computer) return null;
	return rollSkillCheck(actor, "investigation", {
		check: "", attribute: "int", dc: PHONE_TRACE.dc,
		cardExtra: {
			reason: t("spycraft.support.traceReason", { computer: computer.name, time: durationLabel(traceSeconds(caliber)) }),
			apply: { kind: "phoneTrace", by: "owner", item: item.uuid }
		}
	});
}

/**
 * A trace check's Apply: a success narrows the call down one step (p284).
 * @param {ChatMessage} _message
 * @param {object} state
 * @param {string} tier
 */
async function applyTrace(_message, state, tier) {
	const item = await fromUuid(state.apply.item);
	if (!item) return;
	if (!succeeded(tier)) {
		return postResult(item.parent, item.name, [t("spycraft.support.traceMissed")]);
	}
	const successes = Math.min(PHONE_TRACE.checks, (item.getFlag(SYSTEM_ID, TRACE_FLAG) ?? 0) + 1);
	await item.setFlag(SYSTEM_ID, TRACE_FLAG, successes);
	return postResult(item.parent, item.name, [t("spycraft.support.traceNarrowed", { area: t(`spycraft.support.traceAreas.${traceArea(successes)}`), count: successes })]);
}

/** Start a trace over, for another call. @param {Item} item */
const resetTrace = (item) => item.unsetFlag(SYSTEM_ID, TRACE_FLAG);

/**
 * The GC shields the person a Cell Phone Dump names (p284): 2 of the GC's action dice, and the pick comes back.
 * @param {Item} item
 */
async function shieldDump(item) {
	if (!game.user.isGM || !(await spendGcDice(PHONE_DUMP_SHIELD))) return;
	const actor = item.parent;
	await postResult(actor, item.name, [t("spycraft.support.shielded", { name: actor.name, dice: PHONE_DUMP_SHIELD })]);
	await item.delete();
}

/* -------------------------------------------- */
/*  Detention and Lodging (M120)                 */
/* -------------------------------------------- */

/**
 * A character's Lifestyle, as Detention reads it (p288): an agent's own with their origin's bonus to it (p23–28), or an
 * NPC's Wealth grade, which stands for each of its Wealth statistics (p445). An NPC with no Wealth has none to read.
 * @param {Actor|null} actor
 * @returns {number|null}
 */
export const lifestyleOf = (actor) => (actor?.type === "agent" ? actor.system.wealth?.lifestyleTotal ?? actor.system.wealth?.lifestyle ?? null
	: actor?.type === "npc" ? actor.system.grades?.wealth || null : null);

/**
 * Who a Detention pick holds now, and the days they have left (p288).
 * @param {Item} item
 * @returns {{name: string, lifestyle: number, days: number, since: number, left: number}|null}
 */
export function detainee(item) {
	const held = item?.getFlag?.(SYSTEM_ID, DETAINED_FLAG);
	if (!held?.name) return null;
	const passed = Math.floor(Math.max(0, game.time.worldTime - (held.since ?? 0)) / TIME_UNITS.day);
	return { ...held, left: Math.max(0, held.days - passed) };
}

/**
 * Detain someone with a Detention pick (p288): a captured criminal or enemy of the Faction, the user's target if they
 * have one. Their Lifestyle may be no more than 2 × the pick's Power Rating, and they're held for as many days as the
 * difference between their Lifestyle and the Power Rating, 1 at least.
 * @param {Item} item
 * @param {{name?: string, lifestyle?: number}} [who] The detainee, when it's already known; asked otherwise.
 * @returns {Promise<void|null>}
 */
export async function detain(item, who = null) {
	const actor = item.parent;
	if (!actor?.isOwner) return null;
	const target = targetedActor();
	const form = who ?? await askFields({
		title: item.name, icon: "fa-solid fa-handcuffs", hint: t("spycraft.support.detainHint", { limit: detention({ pr: item.system.powerValue ?? 0, lifestyle: 0 }).limit }),
		fields: [
			{ name: "name", label: t("spycraft.support.detainName"), text: true, value: target?.name ?? "" },
			{ name: "lifestyle", label: t("spycraft.support.detainLifestyle"), value: lifestyleOf(target) ?? 1, min: 0 }
		],
		ok: t("spycraft.support.detain")
	});
	if (!form) return null;
	const name = String(form.name ?? "").trim() || t("spycraft.support.detainSomeone");
	const lifestyle = wholeNumber(form.lifestyle);
	const power = item.system.powerValue ?? 0;
	const { allowed, limit, days } = detention({ pr: power, lifestyle });
	if (!allowed) return postResult(actor, item.name, [t("spycraft.support.cantDetain", { name, lifestyle, limit, power })]);
	await item.setFlag(SYSTEM_ID, DETAINED_FLAG, { name, lifestyle, days, since: game.time.worldTime });
	return postResult(actor, item.name, [t("spycraft.support.detained", { name, days, lifestyle, power })]);
}

/** Let a Detention pick's prisoner go, released or eliminated as the team decides (p288). @param {Item} item */
async function endDetention(item) {
	const held = detainee(item);
	if (!held || !item.isOwner) return null;
	await item.unsetFlag(SYSTEM_ID, DETAINED_FLAG);
	return postResult(item.parent, item.name, [t("spycraft.support.detentionOver", { name: held.name })]);
}

/** @param {Item|null|undefined} item @returns {boolean} Whether it's a cover identity that still serves: intact, and not blown (p288). */
const usableCover = (item) => item?.type === "gear" && item.system.itemKind === "coverIdentity" && item.system.condition === "intact"
	&& !item.getFlag(SYSTEM_ID, BLOWN_FLAG);

/**
 * The cover identity put up for a lodging. One that has since been blown, broken or given up covers the booking no
 * longer: a blown cover identity can't be used for any purpose (p288).
 * @param {Item} item
 * @returns {{actor: string, item: string, name: string}|null}
 */
export function lodgingCover(item) {
	const kept = item?.getFlag?.(SYSTEM_ID, LODGING_COVER_FLAG) ?? null;
	if (!kept) return null;
	return usableCover(fromUuidSync(kept.actor)?.items?.get(kept.item)) ? kept : null;
}

/**
 * Put a cover identity up for a lodging's booking (p285), so its name can't be spotted as false: one of the team's
 * that the user owns, as with admitting a patient, so nobody books under a teammate's cover without them.
 * @param {Item} item The lodging.
 * @returns {Promise<void|null>}
 */
async function putUpCover(item) {
	const owner = item.parent;
	if (!owner?.isOwner) return null;
	const covers = [...new Set([owner, ...playerAgents()])].filter((agent) => agent.isOwner).flatMap((agent) => agent.items.filter(usableCover).map((other) => ({ agent, cover: other })));
	if (!covers.length) {
		warn("spycraft.support.noCover");
		return null;
	}
	const uuid = await chooseOption({
		title: item.name, label: t("spycraft.support.lodgingCover"),
		options: covers.map(({ agent, cover }) => ({ value: cover.uuid, label: t("spycraft.support.lodgingCoverOption", { name: agent.name, item: cover.name }) }))
	});
	const chosen = covers.find(({ cover }) => cover.uuid === uuid);
	if (!chosen) return null;
	await item.setFlag(SYSTEM_ID, LODGING_COVER_FLAG, { actor: chosen.agent.uuid, item: chosen.cover.id, name: chosen.agent.name });
	return postResult(owner, item.name, [t("spycraft.support.lodgingCovered", { name: chosen.agent.name, item: chosen.cover.name })]);
}

/** Take the cover identity back from a lodging's booking. @param {Item} item */
async function withdrawCover(item) {
	if (!item.isOwner || !lodgingCover(item)) return null;
	await item.unsetFlag(SYSTEM_ID, LODGING_COVER_FLAG);
	return postResult(item.parent, item.name, [t("spycraft.support.lodgingUncovered")]);
}

/**
 * The GC has someone look into a lodging's booking (p285): an Investigation/Research check at DC 20, with the Bribe
 * tag beside its own Language tag, made by the character whose token the GC controls or targets. With a cover identity
 * put up there's nothing to spot, and nothing is rolled.
 * @param {Item} item The lodging.
 * @returns {Promise<ChatMessage|void|null>}
 */
export async function checkLodgingName(item) {
	if (!game.user.isGM) return null;
	const owner = item.parent;
	const cover = lodgingCover(item);
	const { dc, tags } = lodgingNameCheck({ cover: Boolean(cover) });
	if (dc === null) return postResult(owner, item.name, [t("spycraft.support.lodgingHolds", { name: cover.name })]);
	// A character makes it: an agent or an NPC, and not the one whose booking it is.
	const able = (actor) => ["agent", "npc"].includes(actor?.type) && actor !== owner;
	const checker = actingActor(able) ?? [targetedActor()].find(able) ?? null;
	if (!checker) {
		warn("spycraft.support.lodgingChecker");
		return null;
	}
	return rollSkillCheck(checker, LODGING_NAME.skill, {
		// Investigation/Research has the Language tag already; the booking adds Bribe.
		check: LODGING_NAME.check, dc, fresh: true, extraTags: tags.filter((tag) => tag !== "LNG"),
		cardExtra: { reason: t("spycraft.support.lodgingReason", { item: item.name, owner: owner.name }) }
	});
}

/* -------------------------------------------- */
/*  Skeleton crews                               */
/* -------------------------------------------- */

/**
 * How big an owned vehicle's skeleton crew is (p291), by where it came from.
 * @param {Item} vehicle
 * @returns {number}
 */
function crewSize(vehicle) {
	const source = vehicle.system.pick?.source ?? "";
	const from = MISSION_SOURCES.includes(source) ? "mission" : source === "lifestyle" ? "lifestyle" : "possession";
	return skeletonCrew({ occupancy: vehicle.system.crew ?? 0, source: from, team: playerAgents().length || 1 });
}

/**
 * Call an owned vehicle's skeleton crew (p291): Tier I vehicle crew members, as many as its first Occupancy number
 * less 1 (a Possession) or less the team (mission gear). They serve as long as the vehicle does, and get into it on
 * the map when it can be told which vehicle that is (crewOnMap).
 * @param {Item} vehicle
 */
async function callCrew(vehicle) {
	const count = crewSize(vehicle);
	if (!count) return warn("spycraft.support.noCrew", { vehicle: vehicle.name });
	const board = crewOnMap(vehicle);
	const crew = await sendFor({
		kind: "crew", resource: vehicle.uuid, npc: CREW_MEMBER.npc, tier: CREW_MEMBER.tier, crowd: count, lasts: "mission",
		name: t("spycraft.support.crewName", { vehicle: vehicle.name, count }), owner: vehicle.parent.uuid, ...(board ? { board: board.uuid } : {})
	});
	if (crew) await postResult(vehicle.parent, vehicle.name, [t("spycraft.support.crewCame", { count, vehicle: vehicle.name })]);
	return crew;
}

/**
 * The vehicle on the map an owned vehicle's crew boards (p291): the one its owner is aboard, else the only vehicle in
 * play with its name.
 * @param {Item} vehicle The owned vehicle item.
 * @returns {Actor|null}
 */
function crewOnMap(vehicle) {
	return crewVehicleFor({ itemName: vehicle.name, ownerVehicle: vehicleAboard(vehicle.parent)?.vehicle ?? null, vehicles: actorsInPlay({ type: "vehicle" }) });
}

/** The GC's side of a player's request to seat their vehicle's crew. */
const BOARD_QUERY = `${SYSTEM_ID}.boardCrew`;

/**
 * Put an owned vehicle's crew into a vehicle on the map (p291): the one its owner is aboard, else the one vehicle token
 * the user targets, else the only one in play with its name. A vehicle the user doesn't own is the active GC's to
 * change.
 * @param {Item} vehicle The owned vehicle item.
 */
async function boardCrew(vehicle) {
	const crew = sentBy(vehicle)[0];
	if (!crew) return;
	const targeted = [...game.user.targets].map((token) => token.actor).filter((actor) => actor?.type === "vehicle");
	const board = vehicleAboard(vehicle.parent)?.vehicle ?? (targeted.length === 1 ? targeted[0] : null) ?? crewOnMap(vehicle);
	if (!board) return warn("spycraft.support.crewNoVehicle", { vehicle: vehicle.name });
	await askOrRun(BOARD_QUERY, answerBoardCrew, { resource: vehicle.uuid, vehicle: board.uuid }, { local: board.isOwner });
}

/**
 * Seat a crew, for the user who asks: only the crew of an item they own, in a vehicle they may put it in (mayBoard).
 * @param {{resource: string, vehicle: string}} data
 * @param {{user: User}} context
 * @returns {Promise<boolean>}
 */
async function answerBoardCrew({ resource, vehicle }, { user }) {
	const [item, board] = await Promise.all([fromUuid(resource), fromUuid(vehicle)]);
	const crew = item ? sentBy(item)[0] : null;
	if (!crew || board?.type !== "vehicle" || !item.testUserPermission(user, "OWNER")) return false;
	if (!mayBoard(board, { user, owner: item.parent, resource: item }) && !targetedBy(user, board)) return false;
	return boardVehicle(board, crew);
}

/**
 * Whether a user targets one of a vehicle's tokens.
 * @param {User} user
 * @param {Actor} vehicle
 * @returns {boolean}
 */
const targetedBy = (user, vehicle) => [...(user.targets ?? [])].some((token) => token.actor === vehicle);

/* -------------------------------------------- */
/*  The gear sheet                               */
/* -------------------------------------------- */

/**
 * The gear sheet's lines and buttons for these picks and an owned vehicle's crew.
 * @param {Item} item
 * @param {import("../sheets/gear-play.js").GearPlayHelpers} helpers
 */
function supportPlay(item, { actor, editable, button }) {
	const lines = [];
	const buttons = [];
	if (item.type === "vehicle") {
		const count = crewSize(item);
		const sent = sentBy(item);
		if (!count) return null;
		lines.push(sent.length ? t("spycraft.support.crewHere", { name: sent[0].name }) : t("spycraft.support.crewLine", { count }));
		if (editable && !sent.length) buttons.push(button("callCrew", "spycraft.support.callCrew", "fa-solid fa-people-group"));
		// A crew not yet in a vehicle on the map can take its place in one (p291).
		const aboard = sent.length ? vehicleAboard(sent[0]) : null;
		if (sent.length) lines.push(aboard ? t("spycraft.support.crewAboard", { vehicle: aboard.vehicle.name }) : t("spycraft.support.crewNotAboard"));
		if (editable && sent.length && !aboard) buttons.push(button("boardCrew", "spycraft.support.boardCrew", "fa-solid fa-van-shuttle"));
		return { lines, buttons };
	}
	const kind = kindOf(item);
	if (!kind) return null;
	const sent = sentBy(item);
	const people = COMPANIONS[kind];
	if (kind === "trainedAnimal") {
		lines.push(t("spycraft.support.animalLimit", { xp: trainedAnimalXp(item.system.powerValue ?? 0) }));
		if (editable && !sent.length) buttons.push(button("bringAnimal", "spycraft.support.bringAnimal", "fa-solid fa-paw"));
	} else if (people) {
		if (kind === "bodies" && supportVariant(kind, item.name) !== "corpse") lines.push(t("spycraft.support.bodyHint"));
		if (editable && !sent.length) buttons.push(button("sendFor", `spycraft.support.sendFor.${kind}`, "fa-solid fa-user-plus"));
	}
	if (sent.length) lines.push(t("spycraft.support.here", { names: sent.map((other) => other.name).join(", ") }));
	if (kind === "hospitalization") {
		const patients = game.actors.filter((agent) => hospitalStay(agent)?.resource === item.uuid);
		lines.push(patients.length ? t("spycraft.support.inHospital", { names: patients.map((agent) => agent.name).join(", ") }) : t("spycraft.support.hospitalHint"));
		if (editable) buttons.push(button("admit", "spycraft.support.admit", "fa-solid fa-hospital"));
		if (editable && patients.length) buttons.push(button("discharge", "spycraft.support.discharge", "fa-solid fa-door-open"));
	}
	if (kind === "workGroup") {
		const { bonus, result } = workGroupResult(item.system.powerValue ?? 0);
		lines.push(t("spycraft.support.workGroupLine", { bonus: signed(bonus), result }));
		if (editable) buttons.push(button("work", "spycraft.support.putToWork", "fa-solid fa-people-carry-box"));
	}
	if (kind === "smuggling") {
		lines.push(t("spycraft.support.smugglingLine", { caliber: caliberNumeral(Math.min(5, (item.system.caliber || 1))), more: boughtWithStanding(item) ? t("spycraft.support.smugglingStanding") : "" }));
		if (editable) buttons.push(button("smuggle", "spycraft.support.smuggle", "fa-solid fa-box"));
	}
	if (kind === "unmarkedWeapon") {
		const weapon = actor.items.get(item.getFlag(SYSTEM_ID, UNMARKED_FLAG));
		lines.push(weapon ? t("spycraft.support.unmarkedLine", { weapon: weapon.name, dice: UNMARKED_WANTED }) : t(`spycraft.support.unmarkedCovers.${supportVariant(kind, item.name)}`));
		if (editable) buttons.push(button("unmark", "spycraft.support.unmark", "fa-solid fa-eraser"));
	}
	if (kind === "reconnaissance") {
		const variant = supportVariant(kind, item.name);
		lines.push(t(`spycraft.support.recon.${variant}`, { penalty: signed(RECONNAISSANCE[variant].penalty) }));
		if (editable) buttons.push(button("photographs", "spycraft.support.study", "fa-solid fa-images"));
	}
	if (kind === "phoneTrace") {
		const successes = item.getFlag(SYSTEM_ID, TRACE_FLAG) ?? 0;
		const caliber = item.system.caliber || 3;
		lines.push(t("spycraft.support.traceLine", { caliber, time: durationLabel(traceSeconds(caliber)), dc: PHONE_TRACE.dc }));
		if (successes) lines.push(t("spycraft.support.traceNarrowed", { area: t(`spycraft.support.traceAreas.${traceArea(successes)}`), count: successes }));
		if (editable && successes < PHONE_TRACE.checks) buttons.push(button("trace", "spycraft.support.trace", "fa-solid fa-phone-volume"));
		if (editable && successes) buttons.push(button("resetTrace", "spycraft.support.resetTrace", "fa-solid fa-rotate-left"));
	}
	if (kind === "phoneDump") {
		lines.push(t("spycraft.support.dumpLine", { dice: PHONE_DUMP_SHIELD }));
		if (game.user.isGM) buttons.push(button("shield", "spycraft.support.shield", "fa-solid fa-user-shield", { data: { dice: PHONE_DUMP_SHIELD } }));
	}
	// Detention (p288): who it may hold and for how long, and who it holds now.
	if (kind === "detention") {
		const power = item.system.powerValue ?? 0;
		const held = detainee(item);
		lines.push(t("spycraft.support.detentionLine", { limit: power * DETENTION.lifestylePerPower, power }));
		if (held) lines.push(t(held.left > 0 ? "spycraft.support.detentionHolding" : "spycraft.support.detentionUp", { name: held.name, left: held.left, days: held.days }));
		if (editable && !held) buttons.push(button("detain", "spycraft.support.detain", "fa-solid fa-handcuffs"));
		if (editable && held) buttons.push(button("endDetention", "spycraft.support.endDetention", "fa-solid fa-door-open"));
	}
	// A lodging's false name (p285), and the cover identity that hides it.
	if (kind === "lodging") {
		const cover = lodgingCover(item);
		lines.push(cover ? t("spycraft.support.lodgingCoverLine", { name: cover.name }) : t("spycraft.support.lodgingLine", { dc: LODGING_NAME.dc }));
		if (editable && !cover) buttons.push(button("putUpCover", "spycraft.support.putUpCover", "fa-solid fa-id-card"));
		if (editable && cover) buttons.push(button("withdrawCover", "spycraft.support.withdrawCover", "fa-solid fa-id-card-clip"));
		if (game.user.isGM) buttons.push(button("checkLodging", "spycraft.support.checkLodging", "fa-solid fa-magnifying-glass"));
	}
	return { lines, buttons };
}

/**
 * Reconnaissance's penalty on the Search/Perception check made from its photographs (p284).
 * @param {Actor} _actor
 * @param {{cardExtra: object|null}} context
 */
async function reconSituation(_actor, { cardExtra }) {
	const recon = cardExtra?.recon;
	if (!recon) return null;
	return { modifier: recon.penalty, reason: t("spycraft.support.reconReason", { item: recon.item, penalty: signed(recon.penalty) }) };
}

/** Called during init. */
export function registerResourcePicks() {
	registerGearPlay("support", {
		order: 65, context: supportPlay,
		actions: {
			bringAnimal, sendFor: sendForPeople, admit, discharge, work: putToWork, smuggle, unmark, photographs: studyPhotographs,
			trace: traceCall, resetTrace, shield: shieldDump, callCrew, boardCrew,
			detain: (item) => detain(item), endDetention, putUpCover, withdrawCover, checkLodging: checkLodgingName
		}
	});
	CONFIG.queries[BOARD_QUERY] = answerBoardCrew;
	registerCheckSituation("search.perception", reconSituation, { everyRoll: true });
	registerResult("phoneTrace", { label: "spycraft.support.traceApply", run: applyTrace });
}
