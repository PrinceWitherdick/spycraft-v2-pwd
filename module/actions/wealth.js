import { postNote } from "../chat/cards.js";
import { money, t, unitText, warn } from "../i18n.js";
import { LIQUIDATION, liquidateWealth, saleLoss } from "../rules/gear.js";
import { standingKey } from "../rules/mission.js";
import {
	SALES, SALE_HASTE, WEALTH_STATS, WEALTH_STAT_MIN, missionCash, redistributeWealth, reserveItemCash, saleStartingPrice, saleWealthLoss,
	withBonus
} from "../rules/wealth.js";
import { cashUpdate } from "./cash.js";
import { formDialog, rollSkillCheck } from "./check.js";
import { missionEpoch } from "./check-results.js";
import { controls, formatStanding, hasMissionAccess, keepsGear, removeGear, reserveItemCount, spendReserveItems } from "./gear.js";

/**
 * An agent's Wealth and standing turned into money, or moved about (p217, p222–224):
 * - cashing in Wealth points, Reputation, Net Worth or Reserve Common Items in the field (p222), a Financier's
 *   money 20% more (p25);
 * - moving Wealth between statistics between missions, at 2 points for 1 (p217);
 * - selling the home, the personal vehicle, Possessions, Common Items or mission gear with a Haggle check
 *   (p222–224), which costs Wealth or, for what's on loan, Reputation or Net Worth at the mission's end.
 * Wealth points given up are recorded as liquidated, so they don't show as Wealth to spend again; gaining levels
 * earns Wealth back (p224).
 */

/** The window icon of the Wealth dialogs. */
const ICON = "fa-solid fa-sack-dollar";

/** @returns {number} The percentage more a Financier gets cashing in (p25). */
const cashInBonus = (actor) => Number(actor.system.featEffects?.cashInBonus) || 0;

/* -------------------------------------------- */
/*  Cashing in (p222)                            */
/* -------------------------------------------- */

/**
 * What an agent can cash in now, as the Cash In dialog's options: each Wealth statistic whose current score is above 1, positive Reputation
 * (Faction) or Net Worth (Freelance), and Reserve Common Items while they have their mission gear.
 * @param {Actor} actor
 * @returns {{value: string, label: string}[]}
 */
function assetOptions(actor) {
	const system = actor.system;
	const bonus = cashInBonus(actor);
	// Offered by the statistic's current score, which a point pays on and lowers, granted points included (p222; F-059).
	const options = WEALTH_STATS.filter((key) => currentWealth(actor, key) > WEALTH_STAT_MIN).map((key) => ({
		value: key,
		label: t("spycraft.liquidate.statOption", {
			stat: t(`spycraft.wealth.${key}`), score: currentWealth(actor, key), cash: LIQUIDATION.wealthPoint(currentWealth(actor, key)).toLocaleString(game.i18n.lang)
		})
	}));
	const key = standingKey(system.allegiance);
	if (system[key] > 0) {
		options.push({ value: key, label: t(`spycraft.liquidate.${key}Option`, { have: formatStanding(key, system[key]), bonus }) });
	}
	const items = reserveItemCount(actor);
	if (items > 0 && !system.burned) options.push({ value: "reserveItems", label: t("spycraft.liquidate.itemsOption", { count: items }) });
	return options;
}

/**
 * A Wealth statistic's current score: its bought points with what origins and feats add (module/rules/agent.js).
 * @param {Actor} actor
 * @param {string} key A key of WEALTH_STATS.
 * @returns {number}
 */
const currentWealth = (actor, key) => actor.system.wealth?.statTotals?.[key] ?? actor.system._source.wealth[key];

/**
 * The points origins and feats add to a Wealth statistic, less those liquidated before, uncapped (module/rules/agent.js).
 * @param {Actor} actor
 * @param {string} key
 * @returns {number}
 */
const grantedWealth = (actor, key) => actor.system.wealth?.statGrants?.[key]
	?? Math.max(0, currentWealth(actor, key) - actor.system._source.wealth[key]);

/**
 * Cash in an asset (p222): ask which and how much, then lower it and add the money to the agent's cash on hand.
 * - A Wealth statistic gives $10,000 × its current score for each point, one at a time, to no lower than 1: bought
 *   points first, then an origin's or feat's.
 * - Reputation gives $5,000 a point, Net Worth a tenth of what's given up, rounded up.
 * - Each Reserve Common Item gives (1d20 + the Wisdom modifier) × $25.
 * @param {Actor} actor An agent.
 * @returns {Promise<ChatMessage|null>}
 */
export async function liquidateAgentWealth(actor) {
	if (!controls(actor)) return null;
	const statOptions = assetOptions(actor);
	if (!statOptions.length) {
		warn("spycraft.liquidate.nothing");
		return null;
	}
	const wealth = actor.system._source.wealth;
	const form = await formDialog("liquidate", { statOptions, stat: statOptions[0].value, liquidated: wealth.liquidated ? t("spycraft.liquidate.already", { count: wealth.liquidated }) : "", financier: cashInBonus(actor) },
		t("spycraft.liquidate.title", { name: actor.name }), { label: t("spycraft.liquidate.confirm"), icon: ICON, okIcon: ICON });
	if (!form) return null;
	const asset = String(form.stat);
	if (!statOptions.some((option) => option.value === asset)) return null;
	const amount = Math.trunc(Number(form.points)) || 0;
	if (amount <= 0) return null;
	if (WEALTH_STATS.includes(asset)) return cashInWealth(actor, asset, amount);
	if (asset === "reserveItems") return cashInItems(actor, amount);
	return cashInStanding(actor, asset, amount);
}

/**
 * Liquidate points of one Wealth statistic (p222).
 * @param {Actor} actor
 * @param {string} key A key of WEALTH_STATS.
 * @param {number} points
 * @returns {Promise<ChatMessage|null>}
 */
async function cashInWealth(actor, key, points) {
	const wealth = { ...actor.system._source.wealth };
	const result = liquidateWealth(wealth[key], points, grantedWealth(actor, key));
	if (!result.points) return null;
	const cash = cashUpdate(actor, result.cash, t("spycraft.cash.reasons.liquidated", { stat: t(`spycraft.wealth.${key}`) }));
	// The mission began with $100 × Spending Cash² (p219), so a Spending Cash point sold now leaves that sum as it was;
	// the lower score counts from the next mission.
	const kept = key === "spendingCash" ? missionCash(result.before) - missionCash(result.after) : 0;
	if (cash && kept > 0) cash["system.cashLedger"].push({ mission: missionEpoch(), amount: kept, reason: t("spycraft.cash.reasons.startKept") });
	await actor.update({
		[`system.wealth.${key}`]: result.score,
		// Bought points count as given up; granted ones stop raising the statistic (p222; F-059).
		"system.wealth.liquidated": wealth.liquidated + result.bought,
		[`system.wealth.grantedSold.${key}`]: (wealth.grantedSold?.[key] ?? 0) + result.granted,
		...cash
	});
	return postNote(actor, t("spycraft.liquidate.card", {
		name: actor.name,
		count: result.points,
		stat: t(`spycraft.wealth.${key}`),
		cash: result.cash.toLocaleString(game.i18n.lang),
		before: result.before,
		after: result.after
	}));
}

/**
 * Liquidate positive Reputation or Net Worth (p222), a Financier's money 20% more (p25). It doesn't come back but
 * with missions.
 * @param {Actor} actor
 * @param {"reputation"|"netWorth"} key
 * @param {number} amount Points of Reputation, or dollars of Net Worth.
 * @returns {Promise<ChatMessage|null>}
 */
async function cashInStanding(actor, key, amount) {
	const have = actor.system[key];
	const given = Math.min(amount, Math.max(0, have));
	if (!given) return null;
	const cash = withBonus(LIQUIDATION[key](given), cashInBonus(actor));
	await actor.update({
		[`system.${key}`]: have - given,
		...cashUpdate(actor, cash, t(`spycraft.cash.reasons.${key}`))
	});
	return postNote(actor, t("spycraft.liquidate.standingCard", {
		name: actor.name, given: formatStanding(key, given), cash: money(cash), left: formatStanding(key, have - given)
	}));
}

/**
 * Give up Reserve Common Items for money already on the agent (p222): (1d20 + Wisdom modifier) × $25 each, a
 * Financier's 20% more (p25). The Wisdom limit's Reserve goes first, then the Caliber rises'.
 * @param {Actor} actor
 * @param {number} count
 * @returns {Promise<ChatMessage|null>}
 */
async function cashInItems(actor, count) {
	if (!hasMissionAccess(actor)) return null;
	const given = Math.min(count, reserveItemCount(actor));
	if (!given) return null;
	const roll = await new Roll(`${given}d20`).evaluate();
	const wisMod = actor.system.attributes.wis.mod;
	const raised = roll.dice[0].results.reduce((sum, die) => sum + reserveItemCash(die.result, wisMod), 0);
	const cash = withBonus(raised, cashInBonus(actor));
	await actor.update({
		...spendReserveItems(actor, given).update,
		...cashUpdate(actor, cash, t("spycraft.cash.reasons.reserveItems", { count: given }))
	});
	return postNote(actor, t("spycraft.liquidate.itemsCard", { name: actor.name, count: given, cash: money(cash) }), { rolls: [roll] });
}

/* -------------------------------------------- */
/*  Moving Wealth (p217)                         */
/* -------------------------------------------- */

/**
 * Move Wealth from one statistic to another (p217): 2 points for each 1 gained. Between missions only, as the
 * dialog says.
 * @param {Actor} actor An agent.
 * @returns {Promise<ChatMessage|null>}
 */
export async function moveWealth(actor) {
	if (!controls(actor)) return null;
	// A copy: the update below changes the stored data, which the card reads after it (F-058).
	const wealth = { ...actor.system._source.wealth };
	const statOptions = WEALTH_STATS.map((key) => ({ value: key, label: `${t(`spycraft.wealth.${key}`)} ${wealth[key]}` }));
	const form = await formDialog("move-wealth", { statOptions, from: WEALTH_STATS[0], to: WEALTH_STATS[1] },
		t("spycraft.moveWealth.title", { name: actor.name }), { label: t("spycraft.moveWealth.confirm"), icon: ICON, okIcon: "fa-solid fa-right-left" });
	if (!form) return null;
	const from = String(form.from);
	const to = String(form.to);
	const result = redistributeWealth(wealth, from, to, Number(form.gain));
	if (!result.gain) {
		warn("spycraft.moveWealth.none");
		return null;
	}
	await actor.update({
		[`system.wealth.${from}`]: result.from,
		[`system.wealth.${to}`]: result.to,
		"system.wealth.liquidated": wealth.liquidated + result.lost
	});
	return postNote(actor, t("spycraft.moveWealth.card", {
		name: actor.name,
		from: t(`spycraft.wealth.${from}`), fromBefore: wealth[from], fromAfter: result.from,
		to: t(`spycraft.wealth.${to}`), toBefore: wealth[to], toAfter: result.to
	}));
}

/* -------------------------------------------- */
/*  Selling (p222–224)                           */
/* -------------------------------------------- */

/**
 * @typedef {object} Sale What an agent sells, carried on the Haggle check's card until the deal is made.
 * @property {"home"|"vehicle"|"possession"|"commonItem"|"missionGear"|"foundGear"|"missionItem"} kind
 * @property {string} name
 * @property {number} value The street value.
 * @property {number} price The starting price, after how soon it must sell.
 * @property {string} [item] An owned item's id.
 * @property {string} [tag]  A Common Item's name.
 * @property {boolean} [restricted] A restricted item (an R before its street value), legal to sell only through
 *   government channels (p227).
 * @property {"market"|"government"} [channel] Where it's sold.
 */

/** Where a sale is made: anywhere, or through government channels, the only legal place to sell restricted gear (p227). */
const SALE_CHANNELS = Object.freeze(["market", "government"]);

/** Item sources whose gear is the agent's own: Possessions, and the Lifestyle's vehicle (p219, p224). */
const KIND_BY_SOURCE = Object.freeze({ possession: "possession", lifestyle: "vehicle" });

/**
 * Which kind of sale an owned item makes: its own gear by how it came, gear with no pick source (found or taken in
 * the field) found gear, anything else mission gear on loan.
 * @param {Item} item
 * @returns {Sale["kind"]}
 */
const itemKind = (item) => KIND_BY_SOURCE[item.system.pick?.source] ?? (item.system.pick?.source ? "missionGear" : "foundGear");

/**
 * Whether a sale costs the seller nothing but the thing sold: under Long-Term Gear, a Freelance agent sells the gear
 * they keep and bring as they like, with no Net Worth lost (p224).
 * @param {Actor} actor
 * @param {Sale} sale
 * @returns {boolean}
 */
const sellsFreely = (actor, sale) => ["missionGear", "missionItem"].includes(sale.kind) && keepsGear(actor);

/**
 * The SALES row a kind of sale prices by: mission and found gear as Possessions, mission Common Items as Common Items
 * (p223).
 * @param {Sale["kind"]} kind
 * @returns {string}
 */
const saleRow = (kind) => ({ missionGear: "possession", foundGear: "possession", missionItem: "commonItem" })[kind] ?? kind;

/**
 * Everything an agent can sell, as the Sell dialog's options, by `kind:id`.
 * @param {Actor} actor
 * @returns {{value: string, label: string}[]}
 */
function saleOptions(actor) {
	const gear = actor.items.filter((item) => "streetValue" in item.system && item.system.pick).map((item) => ({
		value: `item:${item.id}`,
		label: t(`spycraft.sell.kinds.${itemKind(item)}`, { name: item.name, value: item.system.price === null ? "—" : money(item.system.price) })
	}));
	const tags = (field, kind) => [...actor.system.gear[field]].map((tag) => ({ value: `${kind}:${tag}`, label: t(`spycraft.sell.kinds.${kind}`, { name: tag }) }));
	return [
		{ value: "home:", label: t("spycraft.sell.kinds.home") },
		...gear,
		...tags("commonItems", "commonItem"),
		...tags("missionItems", "missionItem")
	];
}

/**
 * Sell something with a Streetwise/Haggle check (p222–224): ask what, how soon and, where the GC sets it, the street
 * value; then roll the Haggle check as the seller from the starting price. The sale happens when the deal is made
 * from the check's card (completeSale).
 * @param {Actor} actor An agent.
 * @returns {Promise<ChatMessage|null>}
 */
export async function sellAsset(actor) {
	if (!controls(actor)) return null;
	const form = await formDialog("sell", {
		whatOptions: saleOptions(actor),
		hasteOptions: Object.keys(SALE_HASTE).map((key) => ({ value: key, label: t(`spycraft.sell.haste.${key}`) })),
		channelOptions: SALE_CHANNELS.map((key) => ({ value: key, label: t(`spycraft.sell.channels.${key}`) })),
		times: Object.entries(SALES).map(([key, row]) => t("spycraft.sell.timesLine", {
			kind: t(`spycraft.sell.kindNames.${key}`),
			quick: unitText(...row.quick),
			rushed: unitText(...row.rushed)
		}))
	}, t("spycraft.sell.title", { name: actor.name }), { label: t("spycraft.sell.confirm"), icon: "fa-solid fa-tags", okIcon: "fa-solid fa-handshake" });
	if (!form) return null;
	const [type, ...rest] = String(form.what).split(":");
	const id = rest.join(":");
	const item = type === "item" ? actor.items.get(id) : null;
	if (type === "item" && !item) return null;
	const kind = item ? itemKind(item) : type;
	if (!SALES[saleRow(kind)]) return null;
	// The GC sets the street value of a home or a Common Item, and of gear whose table gives none (p222–223).
	const typed = Math.max(0, Math.trunc(Number(form.value)) || 0);
	let value = item?.system.price ?? typed;
	if (SALES[saleRow(kind)].maxValue) value = Math.min(value, SALES[saleRow(kind)].maxValue);
	if (!value) {
		warn("spycraft.sell.noValue");
		return null;
	}
	const haste = form.haste in SALE_HASTE ? form.haste : "standard";
	/** @type {Sale} */
	const sale = {
		kind,
		name: item?.name ?? (type === "home" ? t("spycraft.sell.home") : id),
		value,
		price: saleStartingPrice(value, haste),
		...(item ? { item: item.id } : {}),
		...(["commonItem", "missionItem"].includes(kind) ? { tag: id } : {}),
		// Restricted gear sells legally only through government channels (p227).
		...(item?.system.restricted ? { restricted: true, channel: SALE_CHANNELS.includes(form.channel) ? form.channel : "market" } : {})
	};
	if (sale.restricted && sale.channel !== "government") warn("spycraft.sell.illegal", { name: sale.name });
	return rollSkillCheck(actor, "streetwise", { check: "haggle", cardExtra: { sale } });
}

/**
 * The Wealth statistics an update lowers for a sale of the agent's own things, and the sales counted (p222–223).
 * @param {Actor} actor
 * @param {Sale} sale
 * @returns {{update: object, loss: {stat: string, points: number}}}
 */
function ownSaleUpdate(actor, sale) {
	const wealth = actor.system._source.wealth;
	const counted = { possession: "possessions", commonItem: "commonItems" }[sale.kind];
	const sales = wealth.sales?.mission === missionEpoch() ? wealth.sales : { mission: missionEpoch(), possessions: 0, commonItems: 0 };
	const loss = saleWealthLoss(sale.kind, { lifestyle: wealth.lifestyle, possessions: wealth.possessions, sold: counted ? sales[counted] : 0 });
	const update = {};
	if (counted) update["system.wealth.sales"] = { ...sales, [counted]: sales[counted] + 1 };
	if (loss.points) {
		update[`system.wealth.${loss.stat}`] = wealth[loss.stat] - loss.points;
		update["system.wealth.liquidated"] = wealth.liquidated + loss.points;
	}
	return { update, loss };
}

/**
 * Close a sale once the Haggle check's deal is made, the money already in (p222–224): the thing sold goes, and the
 * agent's own things cost Wealth now, mission gear Reputation or Net Worth at the mission's end.
 * @param {Actor} actor
 * @param {Sale} sale
 * @returns {Promise<string[]>} Lines for the result card.
 */
export async function completeSale(actor, sale) {
	const item = sale.item ? actor.items.get(sale.item) : null;
	if (sale.item && !item) return [t("spycraft.sell.gone", { name: sale.name })];
	const lines = [];
	if (sale.restricted) lines.push(t(sale.channel === "government" ? "spycraft.sell.legalChannel" : "spycraft.sell.illegalLine", { name: sale.name }));
	const update = {};
	if (sellsFreely(actor, sale)) {
		lines.push(t("spycraft.longTerm.soldFreely", { name: actor.name }));
	} else if (sale.kind === "missionGear" || sale.kind === "missionItem") {
		// Gear on loan costs standing, for each item, whatever helps (p224).
		const key = standingKey(actor.system.allegiance);
		const loss = saleLoss(sale.value);
		update["system.gear.sold"] = [...actor.system._source.gear.sold, { name: sale.name, ...loss }];
		lines.push(t("spycraft.sell.standingLoss", { name: actor.name, loss: formatStanding(key, loss[key]) }));
	} else if (sale.kind !== "foundGear") {
		// Gear found in the field is neither the agent's own nor on loan, so it costs nothing more.
		const own = ownSaleUpdate(actor, sale);
		Object.assign(update, own.update);
		if (own.loss.points) {
			lines.push(t("spycraft.sell.wealthLoss", { name: actor.name, points: own.loss.points, stat: t(`spycraft.wealth.${own.loss.stat}`) }));
		}
	}
	if (sale.tag) {
		const field = sale.kind === "commonItem" ? "commonItems" : "missionItems";
		update[`system.gear.${field}`] = [...actor.system._source.gear[field]].filter((tag) => tag !== sale.tag);
	}
	if (!foundry.utils.isEmpty(update)) await actor.update(update);
	if (item) await removeGear(actor, [item]);
	return lines;
}
