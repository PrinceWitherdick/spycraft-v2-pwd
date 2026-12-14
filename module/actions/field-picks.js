import { SCENE_END_ORDER, registerSceneEnd } from "./mission-steps.js";
import { appendControls, flagState, postNote } from "../chat/cards.js";
import { CALIBERS, CATEGORY_LETTERS, MAX_CALIBER } from "../config.js";
import { compareText, t, warn } from "../i18n.js";
import { GC_GAINS } from "../rules/action-dice.js";
import { DELIVERY_TIMES, caliberMoved, caliberRecord, pickPrice } from "../rules/gear.js";
import { standingKey, standingValue } from "../rules/mission.js";
import { canAffordPick, caliberNumeral } from "../rules/wealth.js";
import { pickCatalog } from "../apps/pack-entries.js";
import { SETTINGS, getSetting, setSetting } from "../settings.js";
import { SYSTEM_ID } from "../system-id.js";
import { categoryLabel } from "../sheets/gear-labels.js";
import { adjustGcDice, playerAgents } from "./action-dice.js";
import { activeCampaign } from "./campaign.js";
import { chooseOption, formDialog } from "./check.js";
import { PICK_ITEM_FLAG, pickItemFlag, removePickItem } from "./pick-items.js";
import { missionEpoch, refuse, sceneEpoch } from "./check-results.js";
import {
	controls, deliveryLocationOptions, formatStanding, grantCaliberRise, hasMissionAccess, postDelivery, removeGear, standingAmount, withinTools
} from "./gear.js";

/**
 * Gear in the field beyond the Request check (p223–224, p400): the mission's Caliber rising and falling, the gear
 * swap at the end of a scene it rose in, and picks bought with Reputation or Net Worth, with the items only they buy
 * (p227; M120).
 */

const MIN_CALIBER = Math.min(...CALIBERS);

/** The dialogs' window icon. */
const ICON = "fa-solid fa-briefcase";

/** Flags on the swap offer's and a Reputation pick's cards. */
const SWAP_FLAG = "gearSwap";
const STANDING_FLAG = "standingPick";

/** The Caliber select's choice for what only Reputation or Net Worth buys, which sits past the Calibers (p227; M120). */
const STANDING_ONLY = "only";

/** Mission gear that can be turned in for a new pick: not a team pick, whose Caliber was raised, nor an origin's item. */
const SWAP_SOURCES = Object.freeze(["mission", "request", "reputation", "bundle"]);

/** @returns {import("../rules/gear.js").CaliberRecord} How the Caliber has moved this mission. */
export const currentCaliberRecord = () => caliberRecord(getSetting(SETTINGS.caliberChanges), missionEpoch());

/**
 * Set the mission's Caliber, keeping its record: the highest it reached, and the scene it last rose in.
 * @param {number} to
 * @returns {Promise<number>} The Caliber it was.
 */
export async function moveCaliber(to) {
	const from = getSetting(SETTINGS.missionCaliber);
	// The record first: the Caliber's change fires the hook agents re-derive on, and they read the record's peak.
	const record = caliberMoved(currentCaliberRecord(), from, to, sceneEpoch());
	const saved = await setSetting(SETTINGS.caliberChanges, record, { document: true });
	// A fall is timed by the server's clock, as the items' own creation times are, so gear picked a moment before
	// it isn't read as picked after.
	if (to < from) await setSetting(SETTINGS.caliberChanges, { ...record, fellAt: saved?._stats?.modifiedTime || Date.now() });
	await setSetting(SETTINGS.missionCaliber, to);
	return from;
}

/**
 * Raise the mission Caliber by one (p400): the GC gains 2 action dice, each agent 1 Reserve pick and 3 Reserve Common
 * Items (p223), and the scene ends with a gear swap (p224). GM only.
 * @param {object} [options]
 * @param {boolean} [options.gcDice=true] Whether the GC gains the dice: not for a rise an agent's feat pays for (Total
 *   Control, p211).
 * @param {boolean} [options.note=true] Whether to post the rise; a caller that says more posts its own.
 * @returns {Promise<number|false>} The Caliber it rose to, or false.
 */
export async function raiseCaliber({ gcDice = true, note = true } = {}) {
	const caliber = getSetting(SETTINGS.missionCaliber);
	if (!game.user.isGM || caliber >= MAX_CALIBER) return false;
	await moveCaliber(caliber + 1);
	await Promise.all([
		gcDice ? adjustGcDice(GC_GAINS.caliberStep) : null,
		grantCaliberRise(1),
		note ? postNote(null, t("spycraft.dice.caliberRisen", { caliber: caliberNumeral(caliber + 1) })) : null
	]);
	return caliber + 1;
}

/**
 * Lower the mission Caliber by one (p223): gear already chosen stays, but Reserve picks, Requests and Reputation
 * picks reach only the lower Caliber. The GC gains no dice. GM only.
 * @returns {Promise<boolean>}
 */
export async function lowerCaliber() {
	const caliber = getSetting(SETTINGS.missionCaliber);
	if (!game.user.isGM || caliber <= MIN_CALIBER) return false;
	await moveCaliber(caliber - 1);
	await postNote(null, t("spycraft.dice.caliberFallen", { caliber: caliberNumeral(caliber - 1) }));
	return true;
}

/* -------------------------------------------- */
/*  The gear swap after a Caliber rise (p224)    */
/* -------------------------------------------- */

/**
 * At the end of a scene the Caliber rose in, offer the agents a gear swap with their Faction or network (p224, p400).
 * An End Scene step (module/actions/scene.js endScene), once the next scene has begun.
 * @param {string} ended The scene that ended.
 * @returns {Promise<ChatMessage|null>}
 */
export async function offerGearSwap(ended) {
	if (!game.user.isGM || currentCaliberRecord().roseScene !== ended) return null;
	const caliber = caliberNumeral(getSetting(SETTINGS.missionCaliber));
	return postNote(null, t("spycraft.swap.offer", { caliber }), {
		flags: { [SWAP_FLAG]: { scene: sceneEpoch() } }
	});
}

/**
 * Turn in a piece of mission gear for a new pick from its category, at no cost and with no Request check (p224). The
 * Caliber and Tools limits apply, and it arrives in a Request's delivery time.
 * @param {Actor} actor An agent.
 * @returns {Promise<ChatMessage|null>}
 */
export async function swapGear(actor) {
	if (!controls(actor) || !hasMissionAccess(actor)) return null;
	const items = actor.items.filter((item) => SWAP_SOURCES.includes(item.system.pick?.source));
	if (!items.length) {
		warn("spycraft.swap.nothing", { name: actor.name });
		return null;
	}
	const missionCaliber = getSetting(SETTINGS.missionCaliber);
	const calibers = CALIBERS.filter((caliber) => caliber <= missionCaliber);
	const form = await formDialog("field-pick", {
		intro: t("spycraft.swap.intro"),
		choice: {
			name: "item",
			label: t("spycraft.swap.item"),
			options: items.map((item) => ({
				value: item.id,
				label: `${item.name} (${categoryLabel(item.system.pickCategory)} ${caliberNumeral(item.system.caliber)})`
			}))
		},
		caliberLabel: t("spycraft.swap.caliber"),
		caliberHint: t("spycraft.swap.caliberHint"),
		caliberOptions: calibers.map((caliber) => ({ value: caliber, label: caliberNumeral(caliber) })),
		caliber: missionCaliber,
		locationOptions: deliveryLocationOptions()
	}, t("spycraft.swap.title", { name: actor.name }), { label: t("spycraft.swap.confirm"), icon: ICON, okIcon: "fa-solid fa-right-left" });
	if (!form) return null;
	const item = actor.items.get(String(form.item));
	if (!item) return null;
	const category = item.system.pickCategory;
	const caliber = Math.clamp(Number(form.caliber) || missionCaliber, MIN_CALIBER, missionCaliber);
	if (category && !withinTools(actor, category, caliber)) return null;
	const source = item.system.pick.source;
	await removeGear(actor, [item]);
	return postDelivery(actor, form.location, (time) => ({
		title: t("spycraft.swap.card", { name: actor.name, item: item.name }),
		result: "",
		outcome: t("spycraft.swap.outcome", {
			caliber: caliberNumeral(caliber),
			category: category ? categoryLabel(category) : t("spycraft.swap.anyCategory"),
			time,
			source: t(`spycraft.pickSources.${source}`)
		})
	}), { flags: pickItemFlag(actor, { category, caliber, source }) });
}

/**
 * The agent a user swaps gear for: their own, or one of the player agents they own (all of them, for the GC).
 * @returns {Promise<Actor|null>}
 */
async function swapper() {
	const owned = playerAgents().filter((actor) => actor.isOwner);
	const own = owned.find((actor) => actor === game.user.character);
	if (own || owned.length === 1) return own ?? owned[0];
	if (!owned.length) {
		warn("spycraft.swap.noAgent");
		return null;
	}
	const id = await chooseOption({ title: t("spycraft.swap.who"), options: owned.map((actor) => ({ value: actor.id, label: actor.name })) });
	return id ? game.actors.get(id) ?? null : null;
}

/* -------------------------------------------- */
/*  Picks bought with Reputation or Net Worth    */
/* -------------------------------------------- */

/**
 * A pick's price in one currency, Net Worth at the campaign's scale (p442; F-060).
 * @param {number} caliber
 * @param {"reputation"|"netWorth"} key
 * @returns {number}
 */
const pickCost = (caliber, key) => standingValue(key, pickPrice(caliber), activeCampaign().money);

/**
 * Buy a gear pick with Reputation or Net Worth (Table 4.6, p223): no Request check and no dice, up to the mission's
 * Caliber (and a Faction's Tools), paid in full by this agent from what they have. It arrives in Table 4.5's time, and
 * the GC may deny it, which refunds the cost. The Caliber list ends with what only Reputation or Net Worth buys, which
 * goes on to buyStandingItem (p227; M120).
 * @param {Actor} actor An agent.
 * @returns {Promise<ChatMessage|null>}
 */
export async function buyPickWithStanding(actor) {
	if (!controls(actor) || !hasMissionAccess(actor)) return null;
	const key = standingKey(actor.system.allegiance);
	const have = actor.system[key];
	const missionCaliber = getSetting(SETTINGS.missionCaliber);
	const affordable = CALIBERS.filter((caliber) => caliber <= missionCaliber && canAffordPick(have, pickCost(caliber, key)));
	if (!affordable.length) {
		warn("spycraft.standingPick.cantAfford", { name: actor.name, have: formatStanding(key, have), cost: formatStanding(key, pickCost(MIN_CALIBER, key)) });
		return null;
	}
	const form = await formDialog("field-pick", {
		intro: t("spycraft.standingPick.intro", { have: formatStanding(key, have), netWorth: standingAmount("netWorth", pickCost(1, "netWorth")) }),
		choice: {
			name: "category",
			label: t("spycraft.request.category"),
			options: CATEGORY_LETTERS.map((letter) => ({ value: letter, label: categoryLabel(letter) }))
		},
		caliberLabel: t("spycraft.request.caliber"),
		caliberHint: t("spycraft.standingPick.caliberHint"),
		caliberOptions: [
			...affordable.map((caliber) => ({ value: caliber, label: `${caliberNumeral(caliber)} (${formatStanding(key, pickCost(caliber, key))})` })),
			// What only Reputation or Net Worth buys, each at a cost of its own (p227).
			{ value: STANDING_ONLY, label: t(`spycraft.standingItem.option.${key}`) }
		],
		caliber: affordable[0],
		locationOptions: deliveryLocationOptions()
	}, t(`spycraft.standingPick.title.${key}`, { name: actor.name }), { label: t("spycraft.standingPick.confirm"), icon: ICON, okIcon: "fa-solid fa-handshake" });
	if (!form) return null;
	const category = CATEGORY_LETTERS.includes(form.category) ? form.category : CATEGORY_LETTERS[0];
	if (form.caliber === STANDING_ONLY) return buyStandingItem(actor, { category, location: form.location });
	const caliber = Math.clamp(Number(form.caliber) || MIN_CALIBER, MIN_CALIBER, missionCaliber);
	if (!withinTools(actor, category, caliber)) return null;
	const cost = pickCost(caliber, key);
	// One agent pays it all, in one currency (p223).
	if (!canAffordPick(actor.system[key], cost)) {
		warn("spycraft.standingPick.cantAfford", { name: actor.name, have: formatStanding(key, actor.system[key]), cost: formatStanding(key, cost) });
		return null;
	}
	await actor.update({ [`system.${key}`]: actor.system[key] - cost });
	return postDelivery(actor, form.location, (time) => ({
		title: t("spycraft.standingPick.card", { name: actor.name, caliber: caliberNumeral(caliber), category: categoryLabel(category) }),
		result: t("spycraft.standingPick.paid", { cost: formatStanding(key, cost), left: formatStanding(key, actor.system[key]) }),
		outcome: t("spycraft.standingPick.outcome", { time })
	}), { flags: { [STANDING_FLAG]: { actor: actor.uuid, key, cost, refunded: false }, ...pickItemFlag(actor, { category, caliber, source: "reputation" }) } });
}

/**
 * Buy an item that only Reputation or Net Worth buys (p227; the sections after Caliber V on Tables 4.9–4.15 and
 * 4.22–4.27): at the cost its own row lists, paid in full by this agent in their one currency (p223). It sits past the
 * Calibers, so neither the mission's Caliber nor a Faction's Tools holds it back. It arrives in Table 4.5's time, the
 * card's button adds that very item, and the GC may deny it, which refunds the cost.
 * @param {Actor} actor An agent.
 * @param {object} [options]
 * @param {string} [options.category] Only this category's items; "" for any.
 * @param {string} [options.location] A key of DELIVERY_TIMES; a city when left out.
 * @param {string} [options.uuid] The item to buy, when it's already chosen.
 * @returns {Promise<ChatMessage|null>}
 */
export async function buyStandingItem(actor, { category = "", location = "", uuid = "" } = {}) {
	if (!controls(actor) || !hasMissionAccess(actor)) return null;
	const key = standingKey(actor.system.allegiance);
	const have = actor.system[key];
	const listed = (await pickCatalog({ world: true, standing: true }))
		.filter((entry) => !category || entry.category === category)
		// A Net Worth cost falls with the GC's Net Worth scale, as every Net Worth value does (p442; F-060).
		.map((entry) => ({ ...entry, cost: standingValue(key, { reputation: 0, netWorth: 0, ...entry.standingCost }, activeCampaign().money) }))
		.filter((entry) => entry.cost > 0)
		.sort((a, b) => a.cost - b.cost || compareText(a.name, b.name));
	if (!listed.length) {
		warn("spycraft.standingItem.none", { category: category ? categoryLabel(category) : t("spycraft.swap.anyCategory") });
		return null;
	}
	const affordable = listed.filter((entry) => canAffordPick(have, entry.cost));
	if (!affordable.length) {
		warn("spycraft.standingItem.cantAfford", { name: actor.name, have: formatStanding(key, have), item: listed[0].name, cost: formatStanding(key, listed[0].cost) });
		return null;
	}
	const chosen = uuid || await chooseOption({
		title: t(`spycraft.standingPick.title.${key}`, { name: actor.name }),
		label: t("spycraft.standingItem.label"),
		hint: t("spycraft.standingItem.hint", { have: formatStanding(key, have) }),
		options: affordable.map((entry) => ({ value: entry.uuid, label: t("spycraft.standingItem.entry", { name: entry.name, cost: formatStanding(key, entry.cost) }) })),
		ok: t("spycraft.standingPick.confirm")
	});
	const entry = affordable.find((option) => option.uuid === chosen);
	if (!entry) {
		// One named outright that the agent can't pay for, or that isn't sold this way.
		const wanted = uuid ? listed.find((option) => option.uuid === uuid) : null;
		if (wanted) warn("spycraft.standingItem.cantAfford", { name: actor.name, have: formatStanding(key, have), item: wanted.name, cost: formatStanding(key, wanted.cost) });
		return null;
	}
	// One agent pays it all, in one currency (p223): checked again, since the choice was open a while.
	if (!canAffordPick(actor.system[key], entry.cost)) {
		warn("spycraft.standingItem.cantAfford", { name: actor.name, have: formatStanding(key, actor.system[key]), item: entry.name, cost: formatStanding(key, entry.cost) });
		return null;
	}
	await actor.update({ [`system.${key}`]: actor.system[key] - entry.cost });
	const place = location in DELIVERY_TIMES ? location : Object.keys(DELIVERY_TIMES)[0];
	return postDelivery(actor, place, (time) => ({
		title: t("spycraft.standingItem.card", { name: actor.name, item: entry.name }),
		result: t("spycraft.standingPick.paid", { cost: formatStanding(key, entry.cost), left: formatStanding(key, actor.system[key]) }),
		outcome: t("spycraft.standingItem.outcome", { time })
	}), {
		flags: {
			[STANDING_FLAG]: { actor: actor.uuid, key, cost: entry.cost, refunded: false },
			...pickItemFlag(actor, { category: entry.category, caliber: entry.caliber, source: "reputation", uuid: entry.uuid })
		}
	});
}

/**
 * The GC denies a pick bought with Reputation or Net Worth (p223): the cost goes back.
 * @param {ChatMessage} message
 * @returns {Promise<boolean>}
 */
export async function denyStandingPick(message) {
	const state = flagState(message, STANDING_FLAG);
	if (!game.user.isGM || !state || state.refunded) return false;
	const actor = fromUuidSync(state.actor);
	if (!actor) return refuse("spycraft.check.gone");
	// Marked first, so a second click can't refund it twice.
	await message.setFlag(SYSTEM_ID, STANDING_FLAG, { ...state, refunded: true });
	// What it brought goes back with the refund, and no more can be added for it.
	await removePickItem(message);
	const picked = flagState(message, PICK_ITEM_FLAG);
	if (picked) await message.setFlag(SYSTEM_ID, PICK_ITEM_FLAG, { ...picked, denied: true });
	await actor.update({ [`system.${state.key}`]: actor.system[state.key] + state.cost });
	await postNote(actor, t("spycraft.standingPick.denied", { name: actor.name, cost: formatStanding(state.key, state.cost) }));
	return true;
}

/**
 * The cards' buttons: the swap for agents' owners while the next scene lasts, the denial for the GC.
 * @param {ChatMessage} message
 * @param {HTMLElement} html
 */
function activateCards(message, html) {
	const swap = flagState(message, SWAP_FLAG);
	if (swap && swap.scene === sceneEpoch() && playerAgents().some((actor) => actor.isOwner)) {
		appendControls(html, [{ action: "swap", icon: "fa-solid fa-right-left", label: t("spycraft.swap.button") }], "swapAction", async () => {
			// The swap happens at the scene's end, before the next one ends (p224).
			if (flagState(message, SWAP_FLAG)?.scene !== sceneEpoch()) return warn("spycraft.swap.over");
			const actor = await swapper();
			return actor ? swapGear(actor) : null;
		});
	}
	const bought = flagState(message, STANDING_FLAG);
	if (bought && !bought.refunded && game.user.isGM) {
		appendControls(html, [{ action: "deny", icon: "fa-solid fa-ban", label: t("spycraft.standingPick.deny") }], "standingAction", () => denyStandingPick(message));
	}
}

/** Called during init. */
export function registerFieldPicks() {
	// A scene the Caliber rose in ends with a gear swap (p224), once the next scene has begun.
	registerSceneEnd(({ ended }) => offerGearSwap(ended), { order: SCENE_END_ORDER.gearSwap });
	Hooks.on("renderChatMessageHTML", activateCards);
}
