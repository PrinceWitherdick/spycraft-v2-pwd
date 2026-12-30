import { postNote } from "../chat/cards.js";
import { t } from "../i18n.js";
import { ANSWER_TIMEOUT, answerBy, answererFor, askAnswerer } from "../queries.js";
import { ASIDE_FLAG, CLEAN_HOURS, favoredSessionDice, motherHenSplit, ownGearPickEntries, pickedPossession } from "../rules/own-gear.js";
import { caliberNumeral } from "../rules/wealth.js";
import { SYSTEM_ID } from "../system-id.js";
import { adjustAgentDice, agentDice, registerSessionStart } from "./action-dice.js";
import { chooseItem, confirm } from "./check.js";
import { refuse } from "./check-results.js";
import { epochs, registerActionPart } from "./feat-rules.js";
import { flatSave } from "./save.js";
import { spycraftDialog } from "../dialogs.js";

/**
 * M92: gear you call your own, the Foundry side (module/rules/own-gear.js).
 * - Favored Gear (p199): as each session starts (module/actions/action-dice.js startSession), each favored item is set
 *   against the mission's Caliber. Below it, the agent gains the difference in dice held apart for that item alone
 *   (`system.actionDice.extra` entries with `item`), which the cards of the rolls made with it may spend (the card's
 *   `madeWith`): a skill check's when the dialog's Made with picks it (module/actions/check-item.js), an attack's
 *   threats. Above it, the agent's player discards the difference in dice, or sets the item aside for the mission (the
 *   item's `favoredAside` flag, {mission}), which the gear data model's `setAside` reads: out of reach, as if not carried.
 * - Clean and Polished (p199): the gear data model keeps when a Possession was set down (`system.awaySince`), still
 *   held once it's picked up after more than 24 hours, so its `unpolished` getter says the benefit lapsed. Its attacks no longer cost an opponent
 *   the extra die, and the feat's Clean a Possession action (a rule's `polish`) takes 1 hour to set it right again.
 * - Mother Hen (p199): before a Possession its owner is carrying makes its Damage save against a Smash, acid on the armor
 *   they wear, the fire or acid a damage card's item saves deal, or a hit that may set off a carried explosive (all by
 *   way of module/actions/item-damage.js),
 *   the owner's player may roll a Reflex save against the damage (flatSave, so Protect the Package counts). On a
 *   success the owner takes half of it, rounded up, past their DR unless the item is armor they wear, and the item
 *   saves against the rest.
 */

export { ASIDE_FLAG };

/** The queries: a favored item over the mission's Caliber, and shielding a Possession. */
const FAVORED_QUERY = `${SYSTEM_ID}.favoredOver`;
const SHIELD_QUERY = `${SYSTEM_ID}.motherHen`;

/** The choices for a favored item over the mission's Caliber. */
const DISCARD = "discard";
const ASIDE = "aside";

/** askAnswerer's answer when no one answered: no one could, or the asking failed or timed out. */
const UNANSWERED = Symbol("unanswered");

/* -------------------------------------------- */
/*  Favored Gear                                 */
/* -------------------------------------------- */

/**
 * The agent's favored items, one for each copy of Favored Gear that names a Possession they hold (p199).
 * @param {Actor} actor
 * @returns {Item[]}
 */
export function favoredItems(actor) {
	const feats = actor.items.filter((item) => item.type === "feat").map((item) => ({ rules: item.system.rules, pick: item.system.pick, pickItem: item.system.pickItem }));
	const inventory = actor.items.map((item) => ({ id: item.id, name: item.name, source: item.system.pick?.source, item }));
	// Each copy's one item (F-153): two Possessions of one name may each be favored.
	const found = ownGearPickEntries(feats, "favored").map((entry) => pickedPossession(inventory, entry.pick, entry.item)?.item);
	return [...new Set(found.filter(Boolean))];
}

/**
 * On the agent's player's client (or the GC's): discard the dice a favored item over the mission's Caliber costs, or
 * set it aside for the mission. With too few dice, it's set aside.
 * @param {{actor: string, item: string, owe: number, caliber: number}} data
 * @returns {Promise<string|null>} The choice, or null if nothing was done.
 */
async function answerFavored({ actor: uuid, item: itemUuid, owe, caliber, ...data }) {
	const closeAt = answerBy(data);
	const actor = fromUuidSync(uuid);
	const item = fromUuidSync(itemUuid);
	if (!actor?.isOwner || !item) return null;
	const affordable = agentDice(actor).value >= owe;
	const choice = affordable ? await spycraftDialog.wait({
		window: { title: t("spycraft.ownGear.overTitle", { name: item.name }), icon: "fa-solid fa-star" },
		content: `<p>${t("spycraft.ownGear.overHint", {
			name: actor.name, item: foundry.utils.escapeHTML(item.name), itemCaliber: caliberNumeral(item.system.caliber), caliber: caliberNumeral(caliber), count: owe
		})}</p>`,
		buttons: [
			{ action: DISCARD, label: t("spycraft.ownGear.discard", { count: owe }), icon: "fa-solid fa-dice", default: true },
			{ action: ASIDE, label: t("spycraft.ownGear.setAside"), icon: "fa-solid fa-box-archive" }
		],
		closeAt,
		rejectClose: false
	}) : ASIDE;
	if (choice !== DISCARD && choice !== ASIDE) return null;
	if (choice === DISCARD) {
		await adjustAgentDice(actor, -owe);
		await postNote(actor, t("spycraft.ownGear.discarded", { name: actor.name, item: item.name, count: owe }));
	} else {
		await item.setFlag(SYSTEM_ID, ASIDE_FLAG, { mission: epochs().mission });
		await postNote(actor, t(affordable ? "spycraft.ownGear.asideNote" : "spycraft.ownGear.asideForced", { name: actor.name, item: item.name, count: owe }));
	}
	return choice;
}

/**
 * What an agent's favored items do as a session starts (p199): below the mission's Caliber, the dice held apart for
 * each (`system.actionDice.extra` entries, which startSession adds with its own); above it, what each costs.
 * @param {Actor} actor
 * @param {number} caliber The mission's.
 * @returns {{extra: object[], gained: string[], over: {item: Item, owe: number}[]}}
 */
function favoredAtSessionStart(actor, caliber) {
	const { die, perGain = 1 } = actor.system.actionDice;
	const result = { extra: [], gained: [], over: [] };
	for (const item of favoredItems(actor).filter((each) => !each.system.setAside)) {
		const { owe, gain } = favoredSessionDice(item.system.caliber, caliber);
		if (gain) {
			result.extra.push({
				id: foundry.utils.randomID(), die, count: gain * perGain, lasts: "session", item: item.name, itemId: item.id,
				source: t("spycraft.ownGear.diceSource", { name: item.name })
			});
			result.gained.push(t("spycraft.ownGear.gainedLine", { item: item.name, count: gain * perGain, die }));
		}
		if (owe) result.over.push({ item, owe });
	}
	return result;
}

/**
 * Settle one agent's favored items once the session has started (p199): note the dice gained, and ask about those
 * over the mission's Caliber. GM only.
 * @param {Actor} actor
 * @param {number} caliber The mission's.
 * @param {ReturnType<typeof favoredAtSessionStart>} favored
 */
async function settleFavored(actor, caliber, { gained, over }) {
	if (gained.length) await postNote(actor, t("spycraft.ownGear.gained", { name: actor.name, items: gained.join("; ") }));
	for (const { item, owe } of over) {
		const data = { actor: actor.uuid, item: item.uuid, owe, caliber };
		const asked = answererFor(actor);
		const answer = await askAnswerer(actor, FAVORED_QUERY, answerFavored, data, {
			timeout: ANSWER_TIMEOUT, waiting: t("spycraft.ownGear.waiting", { name: actor.name }), fallback: UNANSWERED
		});
		// No player answered, or theirs closed the dialog without choosing: the GC chooses, unless the GC was the one asked.
		const unsettled = answer === UNANSWERED || (answer !== DISCARD && answer !== ASIDE && asked !== game.user);
		if (unsettled) await answerFavored(data);
	}
}


/* -------------------------------------------- */
/*  Mother Hen                                   */
/* -------------------------------------------- */

/**
 * On the owner's player's client (or the GC's): ask, then roll the Reflex save, and take half the damage on a success.
 * The owner's half spares the item (the hit's `spare`): it saves against the rest where that damage was dealt, so
 * their half mustn't expose it again (module/actions/explosives.js).
 * @param {{actor: string, item: string, damage: number, types: string[]}} data
 * @returns {Promise<{itemDamage: number}|null>} Null when the owner declines.
 */
async function answerShield({ actor: uuid, item: itemUuid, damage, types, ...data }) {
	const closeAt = answerBy(data);
	const actor = fromUuidSync(uuid);
	const item = fromUuidSync(itemUuid);
	if (!actor?.isOwner || !item) return null;
	const split = motherHenSplit(damage);
	const yes = await confirm(t("spycraft.ownGear.shieldTitle", { item: item.name }), t("spycraft.ownGear.shieldAsk", {
		name: actor.name, item: item.name, dc: damage, owner: split.owner
	}), { closeAt });
	if (!yes) return null;
	const { roll, success } = await flatSave(actor, "reflex", damage);
	await postNote(actor, t(success ? "spycraft.ownGear.shielded" : "spycraft.ownGear.shieldFailed", {
		name: actor.name, item: item.name, result: roll.total, dc: damage, owner: split.owner
	}), { rolls: [roll] });
	if (!success) return null;
	const { applyDamage } = await import("./damage.js");
	// The character's DR counts, except for armor they wear: then the damage reaches them past it (p199).
	const worn = item.type === "armor" && Boolean(item.system.worn);
	await applyDamage(actor, {
		amounts: [split.owner], types: types?.length ? types : ["lethal"], ignoreDr: worn, spare: item.uuid,
		reason: t("spycraft.ownGear.shieldReason", { item: item.name })
	});
	return { itemDamage: split.item };
}

/**
 * Before a Possession saves against damage, let its owner take half of it with Mother Hen (p199): only one they carry,
 * not one set aside for the mission, and only when they hold the feat. Every item-damage path reaches it through damageCarriedItem
 * (module/actions/item-damage.js).
 * @param {Item|null} item
 * @param {number} damage
 * @param {object} [options]
 * @param {string[]} [options.types] The damage's types, as the owner takes them.
 * @returns {Promise<number>} The damage left for the item.
 */
export async function shieldPossession(item, damage, { types = ["lethal"] } = {}) {
	const owner = item?.parent;
	if (!owner || !(damage > 0) || item.system.pick?.source !== "possession" || !item.system.carried || item.system.setAside
		|| !owner.system.featEffects?.shieldPossessions) return damage;
	const answer = await askAnswerer(owner, SHIELD_QUERY, answerShield, { actor: owner.uuid, item: item.uuid, damage, types }, {
		timeout: ANSWER_TIMEOUT, waiting: t("spycraft.ownGear.shieldWaiting", { name: owner.name }), fallback: null
	});
	return Number.isFinite(answer?.itemDamage) ? answer.itemDamage : damage;
}

/* -------------------------------------------- */
/*  Clean and Polished                           */
/* -------------------------------------------- */

/**
 * The Possession to clean: one the character carries whose Clean and Polished lapsed (p199). Spends nothing.
 * @param {Actor} actor
 * @returns {Promise<{item: Item}|false>}
 */
async function prepareClean(actor) {
	const lapsed = actor.items.filter((item) => item.system.pick?.source === "possession" && item.system.unpolished && item.system.carried && !item.system.setAside);
	if (!lapsed.length) return refuse("spycraft.ownGear.nothingToClean", { name: actor.name });
	const item = await chooseItem({ title: t("spycraft.ownGear.cleanTitle", { name: actor.name }), label: t("spycraft.ownGear.cleanWhich"), items: lapsed, actor });
	return item ? { item } : false;
}

/**
 * An hour's cleaning and readjusting, and the feat counts for the item again (p199).
 * @param {Actor} actor
 * @param {object} _rule
 * @param {{item: Item}} state
 */
async function runClean(actor, _rule, { item }) {
	await item.update({ "system.awaySince": null });
	// The hour passes on the game clock, as other abilities' stated time does (F-156).
	const clock = await clockHoursLine(actor, CLEAN_HOURS);
	return postNote(actor, `${t("spycraft.ownGear.cleaned", { name: actor.name, item: item.name, hours: CLEAN_HOURS })} ${clock}`);
}

/**
 * Move the game clock on for an ability's hours (module/actions/class-dice.js advanceClockFor) and say so: Clean and
 * Polished's and Tool Shed's hour (p199), Sum Up's (p73), Sources' (p47), Global Search's (p48), Behind the Scenes' and
 * Cover-Up's (p32–33) and Connected's 1d6 (p34; F-156). In a fight the clock is the combat's, and the GC counts them.
 * @param {Actor} actor
 * @param {number} hours
 * @returns {Promise<string>} The card's line.
 */
export async function clockHoursLine(actor, hours) {
	const { advanceClockFor } = await import("./class-dice.js");
	return t(await advanceClockFor(actor, hours * 3600) ? "spycraft.ownGear.clockMoved" : "spycraft.ownGear.clockKept", { count: hours });
}

/**
 * As clockHoursLine, for an ability's minutes: Soup Her Up's 30 an improvement (p54; F-156), in Assembly's words.
 * @param {Actor} actor
 * @param {number} minutes
 * @returns {Promise<string>} The card's line.
 */
export async function clockMinutesLine(actor, minutes) {
	const { advanceClockFor } = await import("./class-dice.js");
	return t(await advanceClockFor(actor, minutes * 60) ? "spycraft.workbench.clockMoved" : "spycraft.workbench.clockKept", { minutes });
}

/* -------------------------------------------- */
/*  Registration                                 */
/* -------------------------------------------- */

/** Hook up the queries and Clean and Polished's action. Called during init. */
export function registerOwnGear() {
	CONFIG.queries[FAVORED_QUERY] = answerFavored;
	CONFIG.queries[SHIELD_QUERY] = answerShield;
	registerActionPart({ field: "polish", posts: true, prepare: prepareClean, run: runClean });
	// Each favored item is set against the mission's Caliber as a session starts, for dice or a cost (p199).
	registerSessionStart({
		prepare: (agents, { caliber }) => new Map(agents.map((actor) => [actor, favoredAtSessionStart(actor, caliber)])),
		extra: (actor, favored) => favored.get(actor)?.extra ?? [],
		// Its questions wait on the players' answers, so the session's start doesn't wait for them. startSession is the GC's.
		after: (favored, { caliber }) => {
			Promise.all([...favored].map(([actor, entry]) => settleFavored(actor, caliber, entry))).catch((error) => console.error(error));
		}
	});
}
