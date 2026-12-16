import { money, t } from "../i18n.js";
import { askOrRun } from "../queries.js";
import { BOOSTED_POWER_MAX, BOOST_FLAG, BOOST_PERIODS, activeBoost, missionFeatures, stackedBoost, warChestCash } from "../rules/gear-feats.js";
import { PERSONA_FLAG } from "../rules/identities.js";
import { PERIOD_HOOK } from "../settings.js";
import { SYSTEM_ID } from "../system-id.js";
import { chooseItem } from "./check.js";
import { postResult, refuse } from "./check-results.js";
import { epochs, registerActionPart, ruleTitle } from "./feat-rules.js";
import { actorsInPlay, rederiveActors } from "./scene.js";

/**
 * Class abilities that raise one of the character's items' Power Rating for a while (module/rules/gear-feats.js): an
 * action rule's `boostItem` ({kind, per, die}) picks the item, then puts the rule's value, or the roll of the action die
 * the action spent, on it until the scene or mission ends: Custom 'Ware's computer (p37–38), Perfect Cover's identity
 * (p76). The boost is kept in the item's `powerBoosts` flag by the rule's key, which GearModel reads. An action rule's
 * `shareCover` hands each teammate a cover identity linked to one of the character's (Usual Suspects, p76). An action
 * rule's `warChest` spends and rolls up to the War Chest effect's dice for $500 × the total in cash, each teammate's
 * too with War Chest's team effect (p79).
 */

/**
 * The items of a kind an action may boost.
 * @param {Actor} actor
 * @param {"computer"|"coverIdentity"} kind
 * @returns {Item[]}
 */
function boostable(actor, kind) {
	return actor.items.filter((item) => item.system.condition !== "destroyed"
		&& (kind === "computer" ? Boolean(item.system.computer) : item.system.pickKind === "coverIdentity"));
}

/**
 * Pick the item to boost, before anything is spent.
 * @param {Actor} actor
 * @param {object} rule
 * @returns {Promise<Item|false>}
 */
async function prepareBoost(actor, rule) {
	const { kind, die } = rule.boostItem;
	const held = boostable(actor, kind);
	if (!held.length) return refuse(`spycraft.gearFeats.none.${kind}`);
	// A die's result adds to the rating, 10 at most: one already at 10 gains nothing from another die (p76; F-228).
	const items = die ? held.filter((item) => !((item.system.powerValue ?? 0) >= BOOSTED_POWER_MAX)) : held;
	if (!items.length) return refuse("spycraft.gearFeats.atMost", { most: BOOSTED_POWER_MAX });
	return (await chooseItem({ title: ruleTitle(rule), label: t(`spycraft.gearFeats.kinds.${kind}`), items, actor })) ?? false;
}

/**
 * Put the boost on the item: the rule's value, or the roll of the action die spent (Perfect Cover).
 * @param {Actor} actor
 * @param {object} rule
 * @param {Item} item
 */
async function runBoost(actor, rule, item) {
	const { per, die } = rule.boostItem;
	const rolls = [];
	let boost = Math.max(0, Math.trunc(Number(rule.value)) || 0);
	if (die) {
		// The die's result as any of the agent's action dice rolls, their action die bonus with it (Daring, p21).
		const { rollRollerDice } = await import("./action-dice.js");
		const roll = await rollRollerDice(actor, 1);
		rolls.push(roll);
		boost = Math.max(0, roll.total);
	}
	const now = epochs();
	// A die's result is added to what the rule's earlier dice put on this scene, never in place of it (p76; F-228).
	const kept = item.getFlag(SYSTEM_ID, BOOST_FLAG)?.[rule.key];
	const entry = die ? stackedBoost(kept, boost, per, now) : { boost, per, until: now[per] };
	await item.setFlag(SYSTEM_ID, BOOST_FLAG, { [rule.key]: entry });
	await postResult(actor, rule.name, [t(`spycraft.gearFeats.boosted.${per}`, {
		item: item.name, boost, power: item.system.powerValue ?? 0
	})], rolls);
}

/**
 * The Power Rating of the security software Custom 'Ware's computer runs (p38; M93): the computer's own, while it's
 * loaded this mission. Null for any other computer.
 * @param {Item|null} item
 * @returns {number|null}
 */
export function customWarePower(item) {
	const boost = item?.flags?.[SYSTEM_ID]?.[BOOST_FLAG]?.customWare;
	if (!boost || !item.system?.computer || item.system.powerBroken) return null;
	return activeBoost({ customWare: boost }, epochs()) > 0 ? item.system.powerValue ?? null : null;
}

/* -------------------------------------------- */
/*  Usual Suspects (p76)                          */
/* -------------------------------------------- */

/** The query a player's client sends the GC to hand teammates their linked identities. */
const SHARE_QUERY = `${SYSTEM_ID}.shareCover`;

/** The flag a linked identity keeps: the uuid of the identity it's linked to. */
const LINK_FLAG = "linkedCover";

/**
 * The Power Rating of a cover identity's linked copies: 1 less than the original's as it stands, Perfect Cover's boost
 * with it (p76; F-232). A copy keeps the rating it was made at until the identity is shared again.
 * @param {Item} item
 * @returns {number}
 */
const linkedPower = (item) => Math.max(0, (item.system.powerValue ?? item.system.basePower ?? 0) - 1);

/**
 * Give each teammate a cover identity linked to one of the character's, 1 Power Rating lower than its own now
 * (Usual Suspects, p76). A teammate's earlier one linked to the same identity is replaced. Run by the GM, or by a user
 * who owns every actor involved.
 * @param {{item: string}} request
 * @param {{user: User}} context
 * @returns {Promise<string[]|null>} The teammates' names.
 */
async function shareCover(request, { user }) {
	const item = await fromUuid(request?.item ?? "");
	const owner = item?.parent;
	if (!owner || !item.testUserPermission(user, "OWNER") || item.system.pickKind !== "coverIdentity") return null;
	const { playerAgents } = await import("./action-dice.js");
	const power = linkedPower(item);
	const teammates = playerAgents().filter((agent) => agent !== owner && !agent.system.burned);
	await Promise.all(teammates.map(async (teammate) => {
		const old = teammate.items.filter((entry) => entry.getFlag(SYSTEM_ID, LINK_FLAG) === item.uuid).map((entry) => entry.id);
		if (old.length) await teammate.deleteEmbeddedDocuments("Item", old);
		const data = item.toObject();
		delete data._id;
		data.name = t("spycraft.gearFeats.linkedName", { name: item.name, owner: owner.name });
		data.system.powerRating = String(power);
		data.system.pick = { ...(data.system.pick ?? {}), source: "" };
		// From Level 7 each teammate holds theirs as with Flawless Identity, its Profession focus and Interests theirs to
		// define (p76, p211; M86).
		const persona = owner.system.featEffects?.sharedFlawless ? { [PERSONA_FLAG]: { flawless: true, linked: true, focus: "", interests: [] } } : {};
		data.flags = { [SYSTEM_ID]: { [LINK_FLAG]: item.uuid, ...persona } };
		await teammate.createEmbeddedDocuments("Item", [data]);
	}));
	return teammates.map((teammate) => teammate.name);
}

/**
 * Choose which of the character's cover identities the team's are linked to.
 * @param {Actor} actor
 * @param {object} rule
 * @returns {Promise<Item|false>}
 */
const prepareShare = (actor, rule) => prepareBoost(actor, { ...rule, boostItem: { kind: "coverIdentity" } });

/**
 * Hand the linked identities out, and say who got one.
 * @param {Actor} actor
 * @param {object} rule
 * @param {Item} item
 */
async function runShare(actor, rule, item) {
	const local = game.user.isGM || [item.parent, ...(await import("./action-dice.js")).playerAgents()].every((agent) => agent.isOwner);
	const names = await askOrRun(SHARE_QUERY, shareCover, { item: item.uuid }, { local });
	if (!names) return;
	const power = linkedPower(item);
	await postResult(actor, rule.name, [names.length
		? t("spycraft.gearFeats.shared", { names: names.join(", "), item: item.name, power })
		: t("spycraft.gearFeats.noTeammates")]);
}

/* -------------------------------------------- */
/*  War Chest (p79)                               */
/* -------------------------------------------- */

/** The query a player's client sends the GC to pay War Chest's cash to the teammates. */
const CHEST_QUERY = `${SYSTEM_ID}.warChest`;

/**
 * Pay each of the character's teammates the same cash (War Chest at Level 7, p79). Run by the GM, or by a user who
 * owns every agent involved.
 * @param {{actor: string, amount: number, reason: string}} request
 * @param {{user: User}} context
 * @returns {Promise<string[]|null>} The teammates' names.
 */
async function payTeam(request, { user }) {
	const owner = await fromUuid(request?.actor ?? "");
	const amount = Math.max(0, Math.trunc(Number(request?.amount)) || 0);
	if (owner?.type !== "agent" || !owner.testUserPermission(user, "OWNER") || !amount) return null;
	const [{ playerAgents }, { recordCash }] = await Promise.all([import("./action-dice.js"), import("./cash.js")]);
	const reason = String(request.reason ?? "");
	const teammates = playerAgents().filter((agent) => agent !== owner);
	const paid = await Promise.all(teammates.map((teammate) => recordCash(teammate, amount, reason)));
	return teammates.filter((_, index) => paid[index]).map((teammate) => teammate.name);
}

/**
 * Ask how many action dice to spend, up to the Charisma modifier. They're spent once every part of the action has
 * prepared (payWarChest).
 * @param {Actor} actor
 * @param {object} rule
 * @returns {Promise<{count: number, team: boolean}|false>}
 */
async function prepareWarChest(actor, rule) {
	const chest = missionFeatures(actor.system.featEffects ?? {}).warChest;
	const { agentDice, askDice } = await import("./action-dice.js");
	const most = actor.type === "agent" ? Math.min(chest?.dice ?? 0, agentDice(actor).value) : 0;
	if (!most) return refuse("spycraft.gearFeats.warChest.none", { name: actor.name });
	const count = await askDice({ title: ruleTitle(rule), max: most, hint: t("spycraft.gearFeats.warChest.hint", { most }) });
	if (!count) return false;
	return { count, team: Boolean(chest.team) };
}

/**
 * Spend War Chest's action dice.
 * @param {Actor} actor
 * @param {object} rule
 * @param {{count: number}} state
 * @returns {Promise<boolean>}
 */
async function payWarChest(actor, rule, { count }) {
	const { spendRollerDice } = await import("./action-dice.js");
	return (await spendRollerDice(actor, count)) !== false;
}

/**
 * Give back War Chest's action dice when the action goes no further.
 * @param {Actor} actor
 * @param {object} rule
 * @param {{count: number}} state
 */
async function refundWarChest(actor, rule, { count }) {
	const { refundRollerDice } = await import("./action-dice.js");
	await refundRollerDice(actor, count);
}

/**
 * Roll the dice spent and write the cash to the ledger: the character's, and each teammate's too from Level 7.
 * @param {Actor} actor
 * @param {object} rule
 * @param {{count: number, team: boolean}} state
 */
async function runWarChest(actor, rule, { count, team }) {
	const { playerAgents, rollRollerDice } = await import("./action-dice.js");
	const { recordCash } = await import("./cash.js");
	const roll = await rollRollerDice(actor, count);
	const amount = warChestCash(roll.total);
	const reason = t("spycraft.gearFeats.warChest.reason", { name: rule.name });
	await recordCash(actor, amount, reason);
	const lines = [t("spycraft.gearFeats.warChest.gained", { name: actor.name, amount: money(amount), total: roll.total })];
	if (team) {
		const local = game.user.isGM || playerAgents().every((agent) => agent.isOwner);
		const names = await askOrRun(CHEST_QUERY, payTeam, { actor: actor.uuid, amount, reason }, { local });
		if (names?.length) lines.push(t("spycraft.gearFeats.warChest.team", { names: names.join(", "), amount: money(amount) }));
	}
	await postResult(actor, rule.name, lines, [roll]);
}

/** The periods' epochs when the boosts were last worked out, to tell which period a PERIOD_HOOK ended. */
let seenEpochs = null;

/**
 * Work out again the characters with an item boosted for a period that just ended: a scene's boost as a scene ends, a
 * mission's as a mission does. A session's end ends neither.
 */
function rederiveBoosted() {
	const now = epochs();
	const ended = BOOST_PERIODS.filter((per) => seenEpochs?.[per] !== now[per]);
	seenEpochs = now;
	if (!ended.length) return;
	const lapsing = (item) => Object.values(item.flags?.[SYSTEM_ID]?.[BOOST_FLAG] ?? {}).some((entry) => ended.includes(entry?.per));
	rederiveActors(actorsInPlay({ allScenes: true }).filter((actor) => actor.items.some(lapsing)));
}

/** Called during init. */
export function registerGearFeats() {
	registerActionPart({ field: "boostItem", prepare: prepareBoost, run: runBoost, posts: true });
	registerActionPart({ field: "shareCover", prepare: prepareShare, run: runShare, posts: true });
	registerActionPart({ field: "warChest", prepare: prepareWarChest, pay: payWarChest, refund: refundWarChest, run: runWarChest, posts: true });
	CONFIG.queries[SHARE_QUERY] = shareCover;
	CONFIG.queries[CHEST_QUERY] = payTeam;
	Hooks.once("ready", () => {
		seenEpochs = epochs();
	});
	Hooks.on(PERIOD_HOOK, rederiveBoosted);
}
