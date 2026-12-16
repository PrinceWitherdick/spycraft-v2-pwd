import { postNote } from "../chat/cards.js";
import { t } from "../i18n.js";
import { calledInDispositions } from "../rules/standing.js";
import { NPC_QUALITIES } from "../rules/npc-qualities.js";
import {
	TAKEN_AT_FLAG, checkTrained, currentLosses, partnerGift, partnerKind, partnerLoss, partnerRefusal,
	partnerXpLimit, trainedChoices
} from "../rules/partners.js";
import { featCountByTree } from "../rules/feat-rules.js";
import { packId, SYSTEM_ID } from "../system-id.js";
import { askOrRun } from "../queries.js";
import { askFields } from "./check.js";
import { refuse } from "./check-results.js";
import { registerAttackBar } from "./attack-bars.js";
import { activeCampaign } from "./campaign.js";
import { ruleItem, sendFor, worldActor } from "./companions.js";
import { epochs, registerActionPart } from "./feat-rules.js";
import { formatStanding } from "./gear.js";

/**
 * M96: partners, the Foundry side (module/rules/partners.js).
 * - Animal Partner (p203), an action rule's `partner: "animal"`: the player picks a sample animal from the npcs
 *   compendium whose XP reward the feat allows, its 2 trained qualities and a name. The active GC makes it as a
 *   companion (module/actions/companions.js) that never leaves on its own: its `system.partner` names the holder, which
 *   makes it a special character at their career level − 2 with its vitality grade a step higher (module/rules/npc.js),
 *   spending their action dice (module/actions/action-dice.js diceHolder), Helpful toward them, trained by them, and
 *   never attacking them (module/actions/attack-bars.js). Medium or larger it brings Wolf Pack Mastery; Small or
 *   smaller, evasion I.
 * - Personal Lieutenant (p206), an action rule's `partner: "lieutenant"`: the active GC makes an agent the holder's
 *   players own, whose `system.lieutenant` names the holder. Its model holds it to the feat (module/data-models/agent.js):
 *   its level follows the holder's (the feat's `takenAt` flag records the holder's level when they took it), 32
 *   attribute points, 1 action die, and none of Wealth, mission gear, core abilities, contacts, Interests, Subplots or
 *   Caliber shifts. It's one of the team, but not counted in the Threat Level's default, the GC's dice or awards.
 * - Either one's death (the dead status) costs the holder Reputation or Net Worth, once, and is noted in the holder's
 *   `partnersLost` flag ({kind, mission}[]), so a replacement waits for the next mission.
 */

/** The GM's side of a player's request for a lieutenant. */
const QUERY = `${SYSTEM_ID}.partners`;

/** The holder's flag of partners and lieutenants lost, and the dead one's flag that its loss was charged. */
const LOST_FLAG = "partnersLost";
const CHARGED_FLAG = "partnerLossCharged";

/** The class ability an animal partner Small or smaller gains (p203), as an NPC's class ability quality names it. */
const EVASION = "evasion I";

/**
 * The partners or lieutenants an agent has in the world, dead or alive.
 * @param {Actor} holder
 * @param {"animal"|"lieutenant"} kind
 * @returns {Actor[]}
 */
function partnersOf(holder, kind) {
	const id = holder?.id;
	if (!id) return [];
	return game.actors.filter((actor) => (kind ? kindOf(actor) === kind : kindOf(actor)) && holderId(actor) === id);
}

/** @param {Actor} actor @returns {"animal"|"lieutenant"|null} Which kind of partner the actor is, if one. */
const kindOf = (actor) => (actor.type === "npc" && actor.system.partner ? "animal"
	: actor.type === "agent" && actor.system.lieutenant ? "lieutenant" : null);

/** @param {Actor} actor @returns {string|undefined} The id of the agent a partner or lieutenant belongs to. */
const holderId = (actor) => (actor.type === "npc" ? actor.system.partner : actor.system.lieutenant);

/** @param {Actor} actor @returns {boolean} */
const isDead = (actor) => Boolean(actor.statuses?.has("dead"));

/**
 * Why the agent can't make a partner or lieutenant now, if they can't (p203, p206).
 * @param {Actor} actor
 * @param {"animal"|"lieutenant"} kind
 * @returns {string|null} A key under spycraft.partners.refused, or null.
 */
function refusalFor(actor, kind) {
	if (actor.type !== "agent") return "agentsOnly";
	if (kind === "lieutenant" && actor.system.lieutenant) return "lieutenantOwn";
	return partnerRefusal({
		held: actor.items.filter((item) => partnerKind(item) === kind).length,
		living: partnersOf(actor, kind).filter((partner) => !isDead(partner)).length,
		lost: actor.getFlag(SYSTEM_ID, LOST_FLAG) ?? [],
		kind,
		mission: epochs().mission
	});
}

/* -------------------------------------------- */
/*  Animal Partner (p203)                        */
/* -------------------------------------------- */

/**
 * The npcs compendium's animals whose XP reward is no more than the limit, by name.
 * @param {number} limit
 * @returns {Promise<Actor[]>}
 */
async function animalsWithin(limit) {
	const pack = game.packs.get(packId("npcs"));
	if (!pack) return [];
	const animals = (await pack.getDocuments()).filter((actor) => actor.type === "npc" && actor.system.category === "animal");
	return animals.filter((actor) => (actor.system.xp?.total ?? Infinity) <= limit)
		.sort((a, b) => a.name.localeCompare(b.name, game.i18n.lang));
}

/**
 * Ask which animal, which 2 trained qualities and what name (p203). Spends nothing.
 * @param {Actor} actor
 * @param {object} rule
 * @returns {Promise<object|false>}
 */
async function prepareAnimal(actor, rule) {
	const feat = featOf(actor, rule);
	if (!feat) return false;
	const feats = actor.items.filter((item) => item.type === "feat").map((item) => ({ tree: item.system.tree }));
	const limit = partnerXpLimit(featCountByTree(feats));
	const animals = await animalsWithin(limit);
	if (!animals.length) return refuse("spycraft.partners.noAnimals", { limit });
	const choices = trainedChoices(NPC_QUALITIES, []);
	const qualityOptions = choices.map((key) => ({ value: key, label: t(`spycraft.npc.qualityNames.${key}`) }))
		.sort((a, b) => a.label.localeCompare(b.label, game.i18n.lang));
	const form = await askFields({
		title: t("spycraft.partners.animalTitle", { name: actor.name }),
		icon: "fa-solid fa-paw",
		hint: t("spycraft.partners.animalHint", { limit }),
		fields: [
			{ name: "npc", label: t("spycraft.partners.animal"), options: animals.map((animal) => ({ value: animal.uuid, label: `${animal.name} (${animal.system.xp.total} XP)` })), value: animals[0].uuid },
			{ name: "trained1", label: t("spycraft.partners.trained", { number: 1 }), options: qualityOptions, value: qualityOptions[0]?.value ?? "" },
			{ name: "trained2", label: t("spycraft.partners.trained", { number: 2 }), options: qualityOptions, value: qualityOptions[1]?.value ?? "" },
			{ name: "name", label: t("spycraft.partners.name"), text: true, value: "" }
		],
		ok: t("spycraft.partners.take")
	});
	if (!form) return false;
	const sample = animals.find((animal) => animal.uuid === form.npc);
	if (!sample) return false;
	// The 2 it gains, which it mustn't already have (p203).
	const held = sample.system.qualities.map((entry) => entry.key);
	const picked = checkTrained([form.trained1, form.trained2], trainedChoices(NPC_QUALITIES, held));
	if (picked.refusal) return refuse(`spycraft.partners.trainedRefused.${picked.refusal}`);
	return { feat, sample, trained: picked.keys, name: String(form.name ?? "").trim() };
}

/**
 * Make the animal partner beside its holder, and say so.
 * @param {Actor} actor
 * @param {object} rule
 * @param {object} state prepareAnimal's.
 * @returns {Promise<boolean>}
 */
async function runAnimal(actor, rule, { feat, sample, trained, name }) {
	const gift = partnerGift(sample.system.size);
	const qualities = [
		...sample.toObject().system.qualities,
		...trained.map((key) => ({ key, rank: 1, choice: "" })),
		...(gift === "evasion" ? [{ key: "classAbility", rank: 1, choice: EVASION }] : [])
	];
	const wolfPack = gift === "wolfPackMastery" ? await wolfPackMastery() : null;
	const made = await sendFor({
		kind: "partner", resource: feat.uuid, owner: actor.uuid, npc: sample.uuid, name, lasts: "partner",
		items: wolfPack ? [wolfPack] : [],
		system: {
			partner: actor.id, group: false, threatLevel: 0, qualities, trainer: actor.id,
			dispositions: calledInDispositions(actor.id, [], { owner: "helpful" })
		}
	});
	const trainedNames = trained.map((key) => t(`spycraft.npc.qualityNames.${key}`)).join(", ");
	await postNote(actor, made ? t("spycraft.partners.animalMade", {
		name: actor.name, partner: made.name, trained: trainedNames,
		gift: t(`spycraft.partners.gift.${gift}`), level: made.system.threatLevels?.used ?? ""
	}) : t("spycraft.partners.notMade", { name: actor.name }));
	return Boolean(made);
}

/**
 * Wolf Pack Mastery's UUID in the feats compendium (p178), known by the rule only it carries (an adjacent opponent with a
 * teammate beside them is flanked), so a renamed or translated copy is still found.
 * @returns {Promise<string|null>}
 */
async function wolfPackMastery() {
	const pack = game.packs.get(packId("feats"));
	const index = pack ? await pack.getIndex({ fields: ["system.rules"] }) : [];
	const entry = [...index].find((item) => (item.system?.rules ?? []).some((rule) => rule?.kind === "effect" && rule.key === "flankAdjacent"));
	return entry?.uuid ?? null;
}

/* -------------------------------------------- */
/*  Personal Lieutenant (p206)                   */
/* -------------------------------------------- */

/**
 * Ask the lieutenant's name (p206). Spends nothing.
 * @param {Actor} actor
 * @param {object} rule
 * @returns {Promise<object|false>}
 */
async function prepareLieutenant(actor, rule) {
	const feat = featOf(actor, rule);
	if (!feat) return false;
	const form = await askFields({
		title: t("spycraft.partners.lieutenantTitle", { name: actor.name }),
		icon: "fa-solid fa-user-tie",
		hint: t("spycraft.partners.lieutenantHint"),
		fields: [{ name: "name", label: t("spycraft.partners.name"), text: true, value: "" }],
		ok: t("spycraft.partners.make")
	});
	if (!form) return false;
	return { feat, name: String(form.name ?? "").trim() || t("spycraft.partners.lieutenantName", { name: actor.name }) };
}

/**
 * Make the lieutenant, open its sheet for building, and say so.
 * @param {Actor} actor
 * @param {object} rule
 * @param {object} state prepareLieutenant's.
 * @returns {Promise<boolean>}
 */
async function runLieutenant(actor, rule, { feat, name }) {
	const id = await askOrRun(QUERY, answerQuery, { op: "lieutenant", feat: feat.uuid, name });
	const made = id ? game.actors.get(id) : null;
	await postNote(actor, made ? t("spycraft.partners.lieutenantMade", {
		name: actor.name, lieutenant: made.name, level: made.system.lieutenantAllowed?.() ?? 0
	}) : t("spycraft.partners.notMade", { name: actor.name }));
	made?.sheet?.render(true);
	return Boolean(made);
}

/**
 * The GM's side: make a lieutenant for a feat the user owns, owned by the holder's players. GM only.
 * @param {{op: string, feat: string, name: string}} data
 * @param {{user: User}} context
 * @returns {Promise<string|null>} The new actor's id.
 */
async function answerQuery(data, { user }) {
	if (data?.op !== "lieutenant") return null;
	const feat = data.feat ? await fromUuid(data.feat) : null;
	const holder = feat?.parent;
	if (!feat?.testUserPermission?.(user, "OWNER") || holder?.type !== "agent" || partnerKind(feat) !== "lieutenant") return null;
	if (refusalFor(holder, "lieutenant")) return null;
	const players = game.users.filter((other) => !other.isGM && (other.id === user.id || holder.testUserPermission(other, "OWNER")));
	const actor = await Actor.implementation.create({
		name: String(data.name || holder.name).slice(0, 120),
		type: "agent",
		folder: holder.folder?.id ?? null,
		system: { lieutenant: holder.id, allegiance: holder.system.allegiance, faction: holder.system.faction },
		ownership: { default: 0, ...Object.fromEntries(players.map((other) => [other.id, CONST.DOCUMENT_OWNERSHIP_LEVELS.OWNER])) }
	});
	return actor?.id ?? null;
}

/* -------------------------------------------- */
/*  Losing one (p203, p206)                      */
/* -------------------------------------------- */

/**
 * A partner or lieutenant has died: its holder loses Reputation or Net Worth, once, and may replace it only as the
 * next mission starts. The active GC's client.
 * @param {Actor} actor The dead one's world actor.
 */
async function lost(actor) {
	const kind = kindOf(actor);
	const holder = game.actors.get(holderId(actor));
	if (holder?.type !== "agent" || actor.getFlag(SYSTEM_ID, CHARGED_FLAG)) return;
	await actor.setFlag(SYSTEM_ID, CHARGED_FLAG, true);
	const { field, amount } = partnerLoss(holder.system.careerLevel, holder.system.allegiance, activeCampaign().money);
	const mission = epochs().mission;
	await holder.update({
		[`system.${field}`]: (holder.system[field] ?? 0) - amount,
		[`flags.${SYSTEM_ID}.${LOST_FLAG}`]: [...currentLosses(holder.getFlag(SYSTEM_ID, LOST_FLAG), mission), { kind, mission }]
	});
	await postNote(holder, t(`spycraft.partners.died.${kind}`, { name: holder.name, partner: actor.name, cost: formatStanding(field, amount) }));
}

/* -------------------------------------------- */
/*  Helpers and registration                     */
/* -------------------------------------------- */

/**
 * The feat an action rule comes from: its ref is "feat:<item id>/<rule id>". Refuses when a partner can't be made now.
 * @param {Actor} actor
 * @param {object} rule
 * @returns {Item|false}
 */
function featOf(actor, rule) {
	const feat = ruleItem(actor, rule, "feat");
	if (!feat) return false;
	const reason = refusalFor(actor, rule.partner);
	// A lieutenant is named as one, not as a partner (F-098).
	const key = reason === "living" && rule.partner === "lieutenant" ? "livingLieutenant" : reason;
	return reason ? refuse(`spycraft.partners.refused.${key}`, { name: actor.name }) : feat;
}

/**
 * Work an agent's partners and lieutenants out again, and redraw their open sheets: their numbers follow the holder's
 * career level.
 * @param {Actor} holder
 */
function refreshPartners(holder) {
	for (const actor of partnersOf(holder)) {
		actor.reset();
		// `sheet` would make a sheet for an actor that has none open.
		if (actor._sheet?.rendered) actor._sheet.render();
	}
}

/** Each holder's career level as their partners were last worked out at, so other updates needn't redo them. */
const levelsSeen = new Map();

/** Called during init. */
export function registerPartners() {
	CONFIG.queries[QUERY] = answerQuery;
	registerActionPart({
		field: "partner",
		posts: true,
		prepare: (actor, rule) => (rule.partner === "lieutenant" ? prepareLieutenant(actor, rule) : prepareAnimal(actor, rule)),
		run: (actor, rule, state) => (rule.partner === "lieutenant" ? runLieutenant(actor, rule, state) : runAnimal(actor, rule, state))
	});
	// An animal partner never attacks its holder on purpose, in a fight or out of one (p203).
	registerAttackBar("partner", {
		standing: (attacker, target) => Boolean(attacker.system?.partner) && attacker.system.partner === target.id,
		warning: "spycraft.partners.neverAttacks",
		warningData: (attacker, target) => ({ name: attacker.name, holder: target.token.name })
	});
	// The holder's career level as they take a feat: Personal Lieutenant's levels count from it (p206), a feat for
	// Career Level 1 only is checked against it (p192, p210; F-134), and Talented's and Well-Rounded's ranks count from
	// it (p203; F-196). The builder stamps its own feats: 0 for those taken as the agent is made.
	Hooks.on("preCreateItem", (item) => {
		if (item.parent?.type !== "agent" || item.type !== "feat") return;
		if (Number.isFinite(item.flags?.[SYSTEM_ID]?.[TAKEN_AT_FLAG])) return;
		item.updateSource({ [`flags.${SYSTEM_ID}.${TAKEN_AT_FLAG}`]: item.parent.system.careerLevel ?? 0 });
	});
	// Partners and lieutenants are worked out once their holders are, as the world loads and as a holder changes.
	Hooks.once("ready", () => {
		for (const actor of game.actors.filter((entry) => entry.system?.partner || entry.system?.lieutenant)) actor.reset();
	});
	Hooks.on("updateActor", (actor) => {
		if (actor.type !== "agent" || levelsSeen.get(actor.id) === actor.system.careerLevel) return;
		levelsSeen.set(actor.id, actor.system.careerLevel);
		refreshPartners(actor);
	});
	for (const hook of ["createItem", "deleteItem"]) {
		Hooks.on(hook, (item) => {
			if (item.parent?.type === "agent" && partnerKind(item) === "lieutenant") refreshPartners(item.parent);
		});
	}
	// A partner's or lieutenant's death.
	Hooks.on("createActiveEffect", (effect) => {
		if (!game.users.activeGM?.isSelf || !(effect.parent instanceof Actor) || !effect.statuses?.has("dead")) return;
		const actor = worldActor(effect.parent) ?? effect.parent;
		if (actor.system?.partner || actor.system?.lieutenant) lost(actor).catch((error) => console.error(error));
	});
}
