/**
 * The gear system (Chapter 4): mission picks and the Charisma adjustment,
 * team picks, Reserve picks and Common Items, Possessions, upgrades, kits,
 * Request and Gear checks, Reputation and Net Worth, liquidating assets,
 * carrying capacity and armor. Pure functions with no Foundry dependency.
 * Page numbers are PDF page indexes (printed page + 2).
 */

import { CATEGORY_LETTERS, GEAR_TYPES } from "../config.js";
import { ONE_A_SLOT } from "./carrying.js";
import { KEPT_SOURCE, keptGearValue } from "./long-term-gear.js";
import { WORTHLESS } from "./events.js";
import { housingMax } from "./gear-feats.js";
import { unbuckledDr } from "./grapple.js";
import { toolLimit } from "./organizations.js";
import { vehicleGearProblems } from "./vehicle-upgrades.js";
import { WEALTH_STAT_MIN, personalVehicles, possessionPicks, raisedStat } from "./wealth.js";
import { LARGE_SCALE_UPGRADES, installedCost, limitedUpgradeBarred, locationsOverfilled, opticMountTakes, upgradeBarred, weaponFit } from "./gear-fit.js";
import { possessionKindOf } from "./requested-gear.js";

/**
 * Where an agent's item came from, which decides what it counts against and
 * whether it's lost at the end of the mission (p219–224):
 * - `mission`: a class or Charisma pick in the Intel Phase;
 * - `team`: the team pick three agents chip in for;
 * - `request`: a Reserve pick spent on a Request check;
 * - `reputation`: bought with Reputation or Net Worth;
 * - `bundle`: the GC's mission bundle;
 * - `possession`: personal gear from Possessions;
 * - `lifestyle`: the personal vehicle Lifestyle grants;
 * - `origin`: what a Talent or Specialty hands out for the mission with no pick
 *   spent and no Request check, at the Caliber it names (p20, p23–28);
 * - `assembly`: what an Inventor builds from Reserve Common Items (p77; M93);
 * - `kept`: under Long-Term Gear (p224, module/rules/long-term-gear.js), gear a Freelance agent owns and has left
 *   behind this mission.
 * An item with no source (found in the field, say) counts against nothing.
 */
export const PICK_SOURCES = Object.freeze(["mission", "team", "request", "reputation", "bundle", "origin", "assembly", "possession", "lifestyle", KEPT_SOURCE]);

/** Sources whose gear goes back at the end of the mission (p224). */
export const MISSION_SOURCES = Object.freeze(["mission", "team", "request", "reputation", "bundle", "origin", "assembly"]);

/**
 * Mission gear held to the mission's Caliber and the Faction's Tools (p221): all but what an origin names and what an
 * Inventor assembles, which has its own limits (p77). It's what was requested in the Intel Phase, which Field Test may
 * put under test (p77). The loadout's limits also pass over the bundle, since the GC may add any gear pick to it (p431).
 */
export const LIMITED_SOURCES = Object.freeze(MISSION_SOURCES.filter((source) => source !== "origin" && source !== "assembly"));

/** Sources whose gear the agent keeps: Possessions and the Lifestyle vehicle (p219, p224). */
export const PERSONAL_SOURCES = Object.freeze(PICK_SOURCES.filter((source) => !MISSION_SOURCES.includes(source) && source !== KEPT_SOURCE));

/**
 * Whether gear from a source is the agent's to keep when a mission ends: Wealth's, or what Long-Term Gear keeps (p224).
 * @param {string} source
 * @returns {boolean}
 */
export const isKeptSource = (source) => PERSONAL_SOURCES.includes(source) || source === KEPT_SOURCE;

/**
 * The category an item's pick counts against, from its type (p213): a
 * gear item names its own, Mechanisms are Gadgets, armor is Security, a
 * vehicle weapon is a Vehicle's (Table 4.77 note, p301), and a kit may
 * come from any category. The item models read it from here; an upgrade's
 * follows what it fits.
 * @param {string} type An item type.
 * @param {string} [category] The item's own `category` column.
 * @returns {string} A category letter, or "".
 */
export function defaultPickCategory(type, category = "") {
	switch (type) {
		case "gear": return category;
		case "mechanism": return "G";
		case "weapon": return category === "vehicle" ? "V" : "W";
		case "ammunition": return "W";
		case "armor": return "S";
		case "vehicle": return "V";
		default: return "";
	}
}

/**
 * The categories Charisma-granted picks may come from: Freelancers draw on
 * Electronic, Security, Vehicle and Weapon gear, Faction agents on Gadgets,
 * Tradecraft, Vehicles and Resources (p221).
 */
export const CHARISMA_PICK_CATEGORIES = Object.freeze({
	freelance: Object.freeze(["E", "S", "V", "W"]),
	faction: Object.freeze(["G", "T", "V", "R"])
});

/** Three agents each give up a pick for one team pick (p221). */
export const TEAM_PICK_SIZE = 3;

/**
 * A team pick is chosen as if the mission's Caliber were 1 higher, and can't
 * be raised further (p221). The tables stop at Caliber V.
 * @param {number} caliber The mission's Caliber.
 * @returns {number}
 */
export function teamPickCaliber(caliber) {
	return Math.min(5, caliber + 1);
}

/** The highest Caliber a pick reaches (p213). */
export const MAX_PICK_CALIBER = 5;

/**
 * The picks a category's items take when big budget lifts the Caliber past V
 * (p408): each pick also brings a Caliber I item of its kind, so every pick
 * covers one item of any Caliber and one of Caliber I.
 * @param {number} all  Picks the category's items would take at one each.
 * @param {number} high Of those, the items above Caliber I.
 * @returns {number}
 */
export function bigBudgetPicks(all, high) {
	return Math.max(high, Math.ceil(all / 2));
}

/**
 * @typedef {object} PickCategory
 * @property {string} key          A category letter.
 * @property {number} class        Picks the class tables give.
 * @property {number} spent        Items picked, Reserve picks held, a team pick given and picks traded for upgrades.
 * @property {number} charisma     Charisma picks this category draws on.
 * @property {number} over         Spent beyond what the category can have.
 */

/**
 * An agent's mission picks and what's spent from them (p220–221). The class
 * codes give picks per category. A Charisma bonus adds that many picks, each
 * from the allegiance's Charisma categories; a penalty removes that many from
 * whichever categories the player likes. Spending beyond a category's class
 * picks draws on the Charisma bonus where the category allows it.
 * @param {object} input
 * @param {Record<string, number>} input.classPicks  Per category letter.
 * @param {number} input.chaMod
 * @param {"faction"|"freelance"} input.allegiance
 * @param {Record<string, number>} [input.used]      Mission items picked, per category.
 * @param {Record<string, number>} [input.reserve]   Reserve picks held, per category.
 * @param {string} [input.teamPick]                  The category given to the team pick, if any.
 * @param {Record<string, number>} [input.trades]    Picks traded for upgrades, per category.
 * @param {{picks?: number, categories?: Record<string, number>}} [input.restricted] Picks a Table 7.8 gear
 *   restriction takes (p439): `picks` from whichever categories the player likes, as a Charisma penalty does,
 *   and `categories` from the ones the GC names. A GC's pick from a category the agent has none in comes off
 *   the total instead.
 * @returns {{
 *   categories: PickCategory[],
 *   charisma: {bonus: number, used: number, penalty: number, categories: readonly string[]},
 *   restricted: {picks: number, categories: Record<string, number>, taken: number},
 *   total: {allowed: number, spent: number},
 *   over: boolean
 * }}
 */
export function missionPicks({ classPicks, chaMod, allegiance, used = {}, reserve = {}, teamPick = "", trades = {}, restricted = {} }) {
	const allowed = CHARISMA_PICK_CATEGORIES[allegiance] ?? CHARISMA_PICK_CATEGORIES.faction;
	const bonus = Math.max(0, chaMod);
	const gcPicks = restricted.categories ?? {};
	// A GC's choice from a category with no picks to lose comes off the total, as the player's choice does.
	const unplaced = CATEGORY_LETTERS.reduce((sum, key) => sum + Math.max(0, (gcPicks[key] ?? 0) - (classPicks[key] ?? 0)), 0);
	const chosen = Math.max(0, Math.trunc(restricted.picks ?? 0));
	const lost = chosen + unplaced;
	const penalty = Math.max(0, -chaMod) + lost;
	let charismaLeft = bonus;
	const categories = CATEGORY_LETTERS.map((key) => {
		const own = Math.max(0, (classPicks[key] ?? 0) - (gcPicks[key] ?? 0));
		const spent = (used[key] ?? 0) + (reserve[key] ?? 0) + (teamPick === key ? 1 : 0) + (trades[key] ?? 0);
		const beyond = Math.max(0, spent - own);
		const charisma = allowed.includes(key) ? Math.min(beyond, charismaLeft) : 0;
		charismaLeft -= charisma;
		return { key, class: own, spent, charisma, over: beyond - charisma };
	});
	const classTotal = categories.reduce((sum, category) => sum + category.class, 0);
	const spent = categories.reduce((sum, category) => sum + category.spent, 0);
	const total = { allowed: Math.max(0, classTotal + bonus - penalty), spent };
	return {
		categories,
		charisma: { bonus, used: bonus - charismaLeft, penalty: Math.max(0, -chaMod), categories: allowed },
		// `taken` counts each restricted pick once, wherever it comes off.
		restricted: { picks: lost, categories: gcPicks, taken: chosen + CATEGORY_LETTERS.reduce((sum, key) => sum + Math.max(0, gcPicks[key] ?? 0), 0) },
		total,
		over: spent > total.allowed || categories.some((category) => category.over > 0)
	};
}

/**
 * Common Items: as many as the Wisdom score at creation, then a third of it
 * each mission, rounded up, at least 1 (p219, p221).
 * @param {number} wis The Wisdom score.
 * @returns {{creation: number, mission: number}}
 */
export function commonItemAllowance(wis) {
	return { creation: Math.max(0, wis), mission: Math.max(1, Math.ceil(wis / 3)) };
}

/**
 * Reserve picks and Reserve Common Items together can't exceed the Wisdom
 * modifier; with +0 or less, nothing can be held back (p221).
 * @param {number} wisMod
 * @returns {number}
 */
export function reserveLimit(wisMod) {
	return Math.max(0, wisMod);
}

/**
 * Each rise in the mission's Caliber gives every agent 1 more Reserve pick in
 * any category and 3 more Reserve Common Items (p223).
 * @param {number} steps How far the Caliber rose.
 * @returns {{picks: number, items: number}}
 */
export function caliberRiseReserve(steps) {
	const rise = Math.max(0, steps);
	return { picks: rise, items: 3 * rise };
}

/**
 * @typedef {object} CaliberRecord How the Caliber moved in a mission (p223–224).
 * @property {string} mission   The mission's number.
 * @property {number} peak      The highest Caliber it reached, 0 before any change.
 * @property {string} roseScene The scene it last rose in, "" for none.
 * @property {number} fellAt    When it last fell (server time, ms), 0 for never: gear picked after keeps only the
 *   Caliber then in force (p223).
 */

/**
 * The Caliber's record for this mission: what was stored, or a fresh one when it was another mission's.
 * @param {Partial<CaliberRecord>|null} stored
 * @param {string} mission
 * @returns {CaliberRecord}
 */
export function caliberRecord(stored, mission) {
	if (stored?.mission !== mission) return { mission, peak: 0, roseScene: "", fellAt: 0 };
	return { mission, peak: Math.trunc(stored.peak) || 0, roseScene: String(stored.roseScene ?? ""), fellAt: Number(stored.fellAt) || 0 };
}

/**
 * The record after the Caliber moves from one value to another: a rise marks the scene, so it ends with a gear swap
 * (p224), and the peak keeps the gear picked at the higher Caliber within limits after a fall (p223), which marks
 * the time, so gear picked later is held to the lower Caliber.
 * @param {CaliberRecord} record
 * @param {number} from
 * @param {number} to
 * @param {string} scene The scene's number.
 * @param {number} [at=0] The time of a fall (server time, ms); the caller may set it once the server has said.
 * @returns {CaliberRecord}
 */
export function caliberMoved(record, from, to, scene, at = 0) {
	return {
		...record,
		peak: Math.max(record.peak, from, to),
		roseScene: to > from ? scene : record.roseScene,
		fellAt: to < from ? at : record.fellAt ?? 0
	};
}

/**
 * @typedef {object} PossessionFit A Possession as fitPossessions reads it: its Caliber, and for the feats' Possessions of
 * one kind, its gear kind and quality codes (module/rules/requested-gear.js possessionKindOf). A bare number is a
 * Caliber alone.
 * @property {number} caliber
 * @property {string} [gearKind]
 * @property {string[]} [qualities]
 */

/**
 * An item as fitPossessions reads it.
 * @param {{caliber: number, itemKind?: string, gearKind?: string, qualityList?: {code: string}[]}} item The item's system
 *   data (its `itemKind`), or an inventory entry (its `gearKind`).
 * @returns {PossessionFit}
 */
export const possessionFit = ({ caliber, itemKind, gearKind, qualityList, quantity }) => ({
	caliber, gearKind: itemKind ?? gearKind ?? "", qualities: (qualityList ?? []).map((quality) => quality.code), quantity: Number(quantity) || 1
});

/**
 * Fit Possessions into Table 4.2's personal gear picks (p219). An item fits a
 * pick of its own Caliber or higher; the smallest pick that fits is used. A
 * pick of one kind (Bug Basics' bug, Poison Basics' injector, Superior
 * Documentation's cover identity, p210–211) takes only that kind, and an item
 * of the kind goes in one first.
 * @param {{count: number, caliber: number, kind?: string}[]} slots As possessionPicks and withFavoredGear return them.
 * @param {(number|PossessionFit)[]} held Each Possession.
 * @returns {{slots: {caliber: number, count: number, used: number, kind?: string}[], unplaced: number}}
 */
export function fitPossessions(slots, held) {
	const filled = slots.map(({ count, caliber, kind, quantity }) => ({ caliber, count, used: 0, ...(kind ? { kind } : {}), ...(quantity ? { quantity } : {}) }))
		.sort((a, b) => a.caliber - b.caliber);
	const items = held.map((entry) => (typeof entry === "number" ? { caliber: entry } : entry)).sort((a, b) => b.caliber - a.caliber);
	let unplaced = 0;
	for (const item of items) {
		const open = (entry) => entry.caliber >= item.caliber && entry.used < entry.count;
		// A slot of a kind given singly holds no more than that many: Bug Basics' 1 bug, not a pack of 4 (p210; F-276).
		const fits = (entry) => !entry.quantity || (item.quantity ?? 1) <= entry.quantity;
		const slot = filled.find((entry) => open(entry) && entry.kind && possessionKindOf(entry.kind, item) && fits(entry))
			?? filled.find((entry) => open(entry) && !entry.kind);
		if (slot) slot.used++;
		else unplaced++;
	}
	return { slots: filled.sort((a, b) => b.caliber - a.caliber), unplaced };
}

/**
 * The highest Caliber one more Possession could have and still fit Table 4.2's
 * picks (p219), moving the others about as fitPossessions does. The feats'
 * picks of one kind take it only when it's of that kind (a bug, an injector or
 * a cover identity, p210–211).
 * @param {{count: number, caliber: number, kind?: string}[]} slots As possessionPicks returns them.
 * @param {(number|PossessionFit)[]} held The Possessions held.
 * @param {string} [gearKind=""] The new Possession's gear kind (module/rules/gear-kinds.js).
 * @param {string[]} [qualities=[]] Its quality codes: INJ makes it an injector (p210).
 * @returns {number} 0 when nothing more fits.
 */
export function possessionRoom(slots, held, gearKind = "", qualities = []) {
	const before = fitPossessions(slots, held).unplaced;
	const plain = !gearKind && !qualities.length;
	for (let caliber = MAX_PICK_CALIBER; caliber >= 1; caliber--) {
		if (fitPossessions(slots, [...held, plain ? caliber : { caliber, gearKind, qualities }]).unplaced === before) return caliber;
	}
	return 0;
}

/**
 * Trading picks for upgrades (p214): each pick traded gives twice the
 * mission's Caliber in same-category upgrades.
 * @param {number} caliber The mission's Caliber.
 * @returns {number}
 */
export function upgradesPerPick(caliber) {
	return 2 * caliber;
}

/**
 * Trading a pick down (p214): an item up to 1 Caliber lower, plus 1 upgrade
 * for a Caliber II or III pick or 2 for a Caliber IV or V pick.
 * @param {number} caliber The pick's Caliber.
 * @returns {{caliber: number, upgrades: number}|null} Null at Caliber I.
 */
export function tradeDown(caliber) {
	if (caliber < 2) return null;
	return { caliber: caliber - 1, upgrades: caliber >= 4 ? 2 : 1 };
}

/**
 * How a mission item's pick was made, beyond simply taking it:
 * - `split`: one of the two picks an "Any 2 Caliber … picks" entry gives.
 *   The Electronic, Gadget, Security and Tradecraft tables list one at
 *   Calibers III, IV and V, each giving 2 picks 2 Calibers lower, which can't
 *   be split again (Tables 4.9–4.12, 4.15, p228–237). Two such items share a pick.
 * - `down`: a pick traded down for an item up to 1 Caliber below the mission's,
 *   with 1 or 2 upgrades that go with it (p214). Only categories with
 *   upgrades offer it.
 * - `up`: a pick chosen as if the mission's Caliber were 1 higher, as a feat or
 *   ability allows (Gear Prep, Custom Ride, Heavily Armed, Cutting Edge, p39,
 *   p52, p74, p80; module/rules/gear-feats.js pickFeatures).
 * - `split3`: one of the three Mechanisms an "Any 3 Caliber I Mechanisms" entry gives, which Table 4.10 lists at
 *   Caliber IV alone (p231). Three such items share a pick, and they can't be split again.
 */
export const PICK_MODES = Object.freeze(["", "split", "down", "up", "split3"]);

/** Categories whose tables have split picks (p228–237). */
export const SPLIT_PICK_CATEGORIES = Object.freeze(["E", "G", "S", "T"]);

/**
 * Table 4.10's three-way split (p231): a Gadget pick of Caliber IV or higher may become 3 Caliber I Mechanisms.
 */
export const TRIPLE_SPLIT = Object.freeze({ category: "G", pickCaliber: 4, itemCaliber: 1, items: 3 });

/**
 * The highest Caliber an item may have for how its pick was made, at a
 * mission's Caliber: a split pick's items are 2 lower than the pick, a pick
 * traded down gives one up to 1 lower (p214, p228), and one taken up as a feat
 * allows 1 higher, V at most (p39). A three-way split's items are Caliber I, from a pick that reaches Caliber IV
 * (p231); below that the entry isn't on offer, so nothing fits.
 * @param {string} mode One of PICK_MODES.
 * @param {number} caliber The Caliber the pick itself may have.
 * @returns {number}
 */
export function pickModeCaliber(mode, caliber) {
	if (mode === "split") return caliber - 2;
	if (mode === "split3") return caliber >= TRIPLE_SPLIT.pickCaliber ? TRIPLE_SPLIT.itemCaliber : 0;
	if (mode === "down") return caliber - 1;
	if (mode === "up") return Math.min(MAX_PICK_CALIBER, caliber + 1);
	return caliber;
}

/**
 * Picks a category's mission items use: 1 each, but items from split picks
 * share one per pair (p228), and those of a three-way split one per three (p231).
 * @param {{mode?: string}[]} items One category's items.
 * @returns {number}
 */
export function picksUsed(items) {
	const split = items.filter((item) => item.mode === "split").length;
	const triple = items.filter((item) => item.mode === "split3").length;
	return items.length - split - triple + Math.ceil(split / 2) + Math.ceil(triple / TRIPLE_SPLIT.items);
}

/**
 * The upgrades that come with an item whose pick was traded down (p214): 1 for a Caliber II or III pick, 2 for a
 * Caliber IV or V one. Table 4.13 lists the trade for armor and protective gear at every Caliber from II up, each with
 * 2 upgrades (p234–235), so a piece of armor always brings 2.
 * @param {number} caliber The pick's Caliber.
 * @param {string} [type] The item's type.
 * @returns {number}
 */
export function tradeDownUpgrades(caliber, type = "") {
	const trade = tradeDown(caliber);
	if (!trade) return 0;
	return type === "armor" ? ARMOR_TRADE_DOWN_UPGRADES : trade.upgrades;
}

/** Table 4.13's "Any 1 Caliber … armor or protective gear pick" rows all print 2 in the Upg column (p234–235). */
export const ARMOR_TRADE_DOWN_UPGRADES = 2;

/**
 * Whether an upgrade is the trauma plates (Table 4.14, p235), which fit only the armors Table 4.13 marks (p234–235,
 * p288).
 * @param {string} name
 * @returns {boolean}
 */
export const isTraumaPlates = (name) => /^trauma plates\b/i.test(String(name ?? "").trim());

/**
 * Upgrades that may go in the same item more than once (p214: each upgrade applies once unless its entry says
 * otherwise). Only the technical conversion says so, in a Large or bigger vehicle (p299), which upgradeMisfit counts
 * (module/rules/vehicle-upgrades.js). Staged upgrades (I, II, III) are entries of their own, so each is a different name.
 */
export const REPEATABLE_UPGRADES = Object.freeze([/technical/i]);

/** How Table 4.28 ends the two rows it prints for one vehicle upgrade: fitted at the factory, or from a kit (p247). */
const INSTALLED_AS = /,\s*(factory|kit)$/i;

/**
 * An upgrade's name without how it was installed: Table 4.28 lists "Acceleration increase (stage I), factory" and
 * "…, kit" as two rows, and they're the one upgrade (p247, p298).
 * @param {string} name
 * @returns {string}
 */
export const upgradeTitle = (name) => String(name ?? "").trim().replace(INSTALLED_AS, "");

/**
 * The upgrades installed more than once in one item (p214), but for those that may be (REPEATABLE_UPGRADES). A vehicle
 * upgrade fitted at the factory and again from a kit is the same upgrade twice. Detonators aren't installed upgrades
 * (Table 4.61), and ammunition is counted in stockpiles.
 * @param {{id: string, name?: string, type: string, installedIn?: string, detonator?: boolean}[]} inventory OwnedGear.
 * @returns {{host: string, upgrade: string, count: number}[]} By host id and the upgrade's name, without ", factory"
 *   or ", kit" when both are in.
 */
export function repeatedUpgrades(inventory = []) {
	const counts = new Map();
	for (const item of inventory) {
		if (item.type !== "upgrade" || !item.installedIn || item.detonator) continue;
		const name = restrictedName(upgradeTitle(item.name));
		if (!name || REPEATABLE_UPGRADES.some((pattern) => pattern.test(name))) continue;
		const key = `${item.installedIn}\u0000${name}`;
		const entry = counts.get(key) ?? { host: item.installedIn, upgrade: item.name ?? "", count: 0 };
		if (restrictedName(entry.upgrade) !== restrictedName(item.name)) entry.upgrade = upgradeTitle(item.name);
		entry.count++;
		counts.set(key, entry);
	}
	return [...counts.values()].filter((entry) => entry.count > 1);
}

/**
 * A vehicle weapon that lists no ammunition (missile launchers, torpedoes): each extra stockpile costs 1 upgrade and
 * 10% of the weapon's street value, rounded up (Table 4.29 *, p251; M119).
 */
export const VEHICLE_RELOAD = Object.freeze({ upgrades: 1, percent: 10 });

/**
 * The street value of one extra stockpile for such a weapon: 10% of its own, rounded up (p251).
 * @param {number|null} price The weapon's street value in dollars.
 * @returns {number|null}
 */
export const vehicleReloadValue = (price) => (Number.isFinite(Number(price)) && price !== null ? Math.ceil((Number(price) * VEHICLE_RELOAD.percent) / 100) : null);

/** What ammunition can be paid for with in the Intel Phase (p322). */
export const AMMO_PAYMENTS = Object.freeze(["upgrades", "commonItems"]);

/**
 * What an ammunition item costs in the Intel Phase (p322). Each stockpile
 * costs its listed upgrades or Common Items (the "1/3" column); turning the
 * stockpile a weapon came with into this kind costs 1 upgrade or 3 Common
 * Items less, and nothing when this is one of the weapon's first-stockpile
 * choices. Where no Common Item price is listed, it's paid in upgrades.
 * @param {object} input
 * @param {{upgrades: number|null, commonItems: number|null}} input.cost  The column, as parsePair reads it.
 * @param {number} input.stockpiles           Extra stockpiles held.
 * @param {number} [input.conversions=0]      Weapons whose first stockpile it replaces.
 * @param {boolean} [input.firstStockpile=false]
 * @param {"upgrades"|"commonItems"} [input.paidWith="upgrades"]
 * @param {number} [input.fallback=0] The upgrades a stockpile costs when none is listed: 1 for a vehicle weapon that
 *   lists no ammunition, such as a missile launcher or torpedo (Table 4.29 *, p251; M119).
 * @returns {{upgrades: number, commonItems: number, stockpiles: number, conversion: number}}
 *   The total in each currency, and the part of it for extra stockpiles and for conversions.
 */
export function ammunitionCost({ cost, stockpiles, conversions = 0, firstStockpile = false, paidWith = "upgrades", fallback = 0 }) {
	const items = paidWith === "commonItems" && cost.commonItems !== null;
	const price = (items ? cost.commonItems : cost.upgrades) ?? fallback;
	const discount = items ? 3 : 1;
	const extra = Math.max(0, stockpiles) * price;
	const conversion = firstStockpile ? 0 : Math.max(0, conversions) * Math.max(0, price - discount);
	const total = extra + conversion;
	return { upgrades: items ? 0 : total, commonItems: items ? total : 0, stockpiles: extra, conversion };
}

/**
 * The mission bundle's cost to the base XP reward: 10 × Caliber per pick and
 * 1 per Common Item (p431).
 * @param {number[]} calibers One per pick in the bundle.
 * @param {number} [commonItems=0]
 * @returns {number}
 */
export function bundleXpCost(calibers, commonItems = 0) {
	return calibers.reduce((sum, caliber) => sum + 10 * caliber, 0) + commonItems;
}

/** A check with the Gear tag suffers this without its gear (p103). */
export const NO_GEAR_PENALTY = -4;

/**
 * What each kit grade does for checks with its Gear tag (p215): Grade I
 * removes the no-gear penalty, Grade II adds a +1 gear bonus, Grade III also
 * raises the result cap by 5.
 */
export const KIT_GRADES = Object.freeze({
	1: { bonus: 0, cap: 0 },
	2: { bonus: 1, cap: 0 },
	3: { bonus: 1, cap: 5 }
});

/**
 * The best kit grade a pick of some Caliber buys, whatever its category (p217).
 * @param {number} caliber
 * @returns {number} 1–3.
 */
export function kitGradeForCaliber(caliber) {
	return Math.min(3, Math.max(1, caliber));
}

/** The tags that make a check use gear: Gear and Gear Only (p103). */
export const GEAR_TAGS = Object.freeze(["GER", "GRO"]);

/**
 * Whether a check is made with gear, so its gear grade matters (p103): it carries a gear tag, or its row names gear it
 * benefits from besides (`gearBonus`).
 * @param {{gearBonus?: unknown}|null} row
 * @param {string[]} [tags] The tags it carries as made; the row's by default.
 * @returns {boolean}
 */
export const takesGear = (row, tags = row?.tags ?? []) => Boolean(row?.gearBonus) || tags.some((tag) => GEAR_TAGS.includes(tag));

/**
 * What a check's gear means for the roll (p103, p215). A Gear (GER) check
 * without its gear takes −4; a Gear Only (GRO) check fails outright.
 * @param {object} input
 * @param {string[]} input.tags  The check's tags.
 * @param {number} input.grade   The kit grade used: 0 for none. Gear that isn't a kit counts as grade 1.
 * @returns {{gear: number, cap: number, fails: boolean}}
 */
export function gearTagEffect({ tags, grade }) {
	if (!tags.some((tag) => GEAR_TAGS.includes(tag))) return { gear: 0, cap: 0, fails: false };
	if (grade <= 0) return { gear: tags.includes("GER") ? NO_GEAR_PENALTY : 0, cap: 0, fails: !tags.includes("GER") };
	const kit = KIT_GRADES[Math.min(3, grade)];
	return { gear: kit.bonus, cap: kit.cap, fails: false };
}

/**
 * What a check's gear does to the roll (p103, p215). A check tagged Gear
 * takes −4 without its gear and a Gear Only check fails; a kit adds its
 * grade's bonus and cap. Left to the agent's own gear, a kit counts at the
 * best grade they own and other gear (a computer, a weapon) is assumed at
 * hand. When the row lists several kits, any of them serves and the best one
 * owned counts. A check with both tags needs an item (Gear Only) and benefits
 * from a kit (Gear), so only the kit is looked for.
 * @param {object} input
 * @param {object|null} input.row                The check's Table 2.9 row (module/rules/checks-table.js).
 * @param {Record<string, number>} input.kits    The best grade of each kit owned, as deriveLoadout gives them.
 * @param {string} [input.choice="auto"]         "auto", or a grade from 0 (none) to 3.
 * @param {boolean} [input.freed=false]          A feat frees the check from its gear (Spider Basics' climbing kit, p198;
 *                                               Bandage's First Aid Kit, p174): no penalty or failure without it, though a
 *                                               kit used still adds its grade's bonus and cap (F-129).
 * @returns {{gear: number, cap: number, fails: boolean, name: string}}
 */
export function checkGearEffect({ row, kits, choice = "auto", freed = false }) {
	const both = Boolean(row?.gearBonus);
	const tags = both ? ["GER"] : (row?.tags ?? []);
	const gear = [both ? row.gearBonus : (row?.gear ?? [])].flat();
	const names = gear.map((name) => name.toLowerCase());
	let grade = Number(choice) || 0;
	if (choice === "auto") {
		const owned = Object.entries(kits).filter(([kit]) => names.includes(kit.toLowerCase())).map(([, best]) => best);
		grade = owned.length ? Math.max(...owned) : (names.some((name) => /\bkit$/.test(name)) ? 0 : 1);
	}
	const effect = gearTagEffect({ tags, grade });
	if (freed && (effect.gear < 0 || effect.fails)) return { gear: 0, cap: 0, fails: false, name: gear.join(" or ") };
	return { ...effect, name: gear.join(" or ") };
}

/**
 * The owned kit a check is made with: the best of the kinds its row names
 * (p215), for what a shoddy kit adds to its error range (p405).
 * @param {object|null} row                     The check's Table 2.9 row.
 * @param {Record<string, number>} kits         The best grade of each kit owned (deriveLoadout's).
 * @param {Record<string, string>} kitItems     Which item is that best kit (deriveLoadout's).
 * @returns {string|null} The item's id.
 */
export function kitFor(row, kits, kitItems) {
	const names = [row?.gearBonus ?? row?.gear ?? []].flat().map((name) => String(name).toLowerCase());
	let best = null;
	for (const [kit, grade] of Object.entries(kits ?? {})) {
		if (names.includes(kit.toLowerCase()) && (best === null || grade > kits[best])) best = kit;
	}
	return best === null ? null : kitItems?.[best] ?? null;
}

/** Request checks reach only Calibers I–IV, and never above the mission's (p221). */
export const REQUEST_MAX_CALIBER = 4;

/**
 * The Calibers a Request check may ask for: Caliber V too for a requester with Total Control (p211).
 * @param {number} missionCaliber
 * @param {object} [options]
 * @param {boolean} [options.caliberV=false]
 * @returns {number[]}
 */
export function requestCalibers(missionCaliber, { caliberV = false } = {}) {
	const most = caliberV ? MAX_PICK_CALIBER : REQUEST_MAX_CALIBER;
	return Array.from({ length: Math.max(0, Math.min(most, missionCaliber)) }, (_, index) => index + 1);
}

/** A Gear check succeeds on a result higher than 20 (p222). */
export const GEAR_CHECK_TARGET = 21;

/** A Request check for money brings its result × $200 (p222). */
export const REQUEST_CASH_PER_POINT = 200;

/**
 * Table 4.5: Gear Delivery Time (p221), by where the agent is. Delaying the
 * details halves it and electronic funds take a quarter, rounded up (p222).
 */
export const DELIVERY_TIMES = Object.freeze({
	city: { formula: "3d20", unit: "minutes" },
	town: { formula: "1d6", unit: "hours" },
	near: { formula: "2d6", unit: "hours" },
	far: { formula: "3d6", unit: "hours" },
	remote: { formula: "4d6", unit: "hours" }
});

/** What each quick delivery divides the time by (p222). */
export const DELIVERY_DIVISORS = Object.freeze({ standard: 1, delayedDetails: 2, electronicFunds: 4 });

/**
 * Whether a piece of mission gear's details may be left for later (the sidebar on p222): declared when it's chosen,
 * so only in the Intel Phase, and only for gear the mission or the team's pick gave. Which gear can sensibly be
 * prepared in stages (a cover identity, a tap) is the GC's to say; this only keeps it to when and what the book allows.
 * @param {object} input
 * @param {boolean} input.inPhase Whether the Intel Phase is on.
 * @param {string} input.source The item's pick source.
 * @returns {boolean}
 */
export const mayDelayDetails = ({ inPhase, source }) => Boolean(inPhase) && ["mission", "team", "bundle"].includes(source);

/**
 * A delivery time after a divisor, rounded up.
 * @param {number} time
 * @param {keyof DELIVERY_DIVISORS} [kind="standard"]
 * @returns {number}
 */
export function deliveryTime(time, kind = "standard") {
	return Math.ceil(time / (DELIVERY_DIVISORS[kind] ?? 1));
}

/** One Reputation point is worth $50,000 of Net Worth (p223). */
export const NET_WORTH_PER_REPUTATION = 50000;

/**
 * Table 4.6 (p223): a gear pick of some Caliber costs 2 Reputation or
 * $100,000 Net Worth per Caliber, paid by one agent in one currency. At the
 * book's scale: rules/mission.js standingValue scales the Net Worth (p442; F-060).
 * @param {number} caliber
 * @returns {{reputation: number, netWorth: number}}
 */
export function pickPrice(caliber) {
	return { reputation: 2 * caliber, netWorth: 2 * caliber * NET_WORTH_PER_REPUTATION };
}

/**
 * Money from liquidating assets in the field (p222).
 * - `wealthPoint`: $10,000 × the statistic's current score for each point.
 * - `reputation`: $5,000 per point.
 * - `netWorth`: a tenth of what's given up, rounded up.
 */
export const LIQUIDATION = Object.freeze({
	wealthPoint: (score) => 10000 * score,
	reputation: (points) => 5000 * points,
	netWorth: (amount) => Math.ceil(amount / 10)
});

/**
 * Liquidating points of one Wealth statistic (p222). Each point lowers the
 * statistic's current score by 1 and raises $10,000 × that score as it stood,
 * so they go one at a time, and no statistic drops below 1 (p224). The book
 * doesn't set apart the points an origin or a feat adds (p20–28, p199; F-059),
 * so they can go too: the bought points first, then the granted ones. Bought
 * points standing past the cap of 10 added nothing, so they go with the first
 * point. What's given up stays lost until levels earn it back.
 * @param {number} score  The statistic's bought score now.
 * @param {number} points How many points to liquidate.
 * @param {number} [granted=0] The points origins and feats add to it, less any sold before.
 * @returns {{points: number, cash: number, score: number, bought: number, granted: number, before: number, after: number}}
 *   The points the current score drops by, the money, the new bought score, the bought and granted points given up,
 *   and the current score before and after.
 */
export function liquidateWealth(score, points, granted = 0) {
	const plus = Math.max(0, Math.trunc(granted) || 0);
	const bought = Math.trunc(score) || 0;
	const before = raisedStat(bought + plus);
	const taken = Math.max(0, Math.min(Math.trunc(points) || 0, before - WEALTH_STAT_MIN));
	if (!taken) return { points: 0, cash: 0, score: bought, bought: 0, granted: 0, before, after: before };
	let cash = 0;
	for (let index = 0; index < taken; index++) cash += LIQUIDATION.wealthPoint(before - index);
	const after = before - taken;
	const keptGranted = Math.min(plus, after - WEALTH_STAT_MIN);
	const left = after - keptGranted;
	return { points: taken, cash, score: left, bought: bought - left, granted: plus - keptGranted, before, after };
}

/**
 * Selling mission gear costs standing (p224): 1 Reputation per $50,000 of
 * street value or part of it, or the street value rounded to the nearest
 * $50,000 (at least $50,000) of Net Worth.
 * @param {number} streetValue
 * @returns {{reputation: number, netWorth: number}}
 */
export function saleLoss(streetValue) {
	const value = Math.max(0, streetValue);
	return {
		reputation: Math.max(1, Math.ceil(value / NET_WORTH_PER_REPUTATION)),
		netWorth: Math.max(NET_WORTH_PER_REPUTATION, Math.round(value / NET_WORTH_PER_REPUTATION) * NET_WORTH_PER_REPUTATION)
	};
}

/**
 * Table 4.3: Carrying Capacity (p220), for Strength 1–29: the most a Medium
 * character carries at a light, medium, heavy and extreme load. Anything
 * more is overloaded.
 */
export const CARRYING_CAPACITY = Object.freeze([
	[3, 6, 10, 20], [6, 13, 20, 40], [10, 20, 30, 60], [13, 26, 40, 80], [16, 33, 50, 100],
	[20, 40, 60, 120], [23, 46, 70, 140], [26, 53, 80, 160], [30, 60, 90, 180], [33, 66, 100, 200],
	[38, 76, 115, 230], [43, 86, 130, 260], [50, 100, 150, 300], [58, 116, 175, 350], [66, 133, 200, 400],
	[76, 153, 230, 460], [86, 173, 260, 520], [100, 200, 300, 600], [116, 233, 350, 700], [133, 266, 400, 800],
	[153, 306, 460, 920], [173, 346, 520, 1040], [200, 400, 600, 1200], [233, 466, 700, 1400], [266, 533, 800, 1600],
	[306, 613, 920, 1840], [346, 693, 1040, 2080], [400, 800, 1200, 2400], [466, 933, 1400, 2800]
].map((row) => Object.freeze(row)));

/** Loads in order, lightest first (Table 4.3, p220). */
export const LOADS = Object.freeze(["light", "medium", "heavy", "extreme", "overloaded"]);

/**
 * What Size multiplies Table 4.3's figures by, since they're for a Medium
 * character: Table 5.13's Encumbrance column (p351). The gear chapter's own
 * list (p219) gives Small ×1/2 and has no Tiny; the Size table has every row
 * (Tiny ×1/2, Small ×3/4), so it is the one followed.
 */
export const CARRY_SIZE_FACTORS = Object.freeze({
	N: 1 / 16, F: 1 / 8, D: 1 / 4, T: 1 / 2, S: 3 / 4, M: 1, L: 2, H: 4, G: 8, C: 16, E: 32, V: 64
});

/** A character or animal with 4 or more legs carries 50% more at each load, rounded up (p349). */
export const LEGGED_CARRY = Object.freeze({ legs: 4, factor: 1.5 });

/**
 * The most a Strength score carries at each load. Above 29, each 10 points
 * multiplies the figures for the score 10 lower by 4 (Table 4.3 note, p220).
 * A character other than Medium multiplies them by their Size's factor
 * (Table 5.13, p351), a Small or smaller character's rounded up to the pound
 * (the table's first note). With 4 or more legs, each load is 50% more
 * again, rounded up (p349).
 * @param {number} strength
 * @param {string} [size="M"] A Size letter.
 * @param {object} [options]
 * @param {number} [options.legs=2]
 * @returns {{light: number, medium: number, heavy: number, extreme: number}}
 */
export function carryingCapacity(strength, size = "M", { legs = 2 } = {}) {
	const score = Math.max(0, Math.trunc(strength));
	if (score < 1) return { light: 0, medium: 0, heavy: 0, extreme: 0 };
	let row = score;
	let factor = CARRY_SIZE_FACTORS[size] ?? 1;
	while (row > 29) {
		row -= 10;
		factor *= 4;
	}
	const legged = legs >= LEGGED_CARRY.legs;
	const [light, medium, heavy, extreme] = CARRYING_CAPACITY[row - 1].map((pounds) => {
		// The Small and smaller rows round up (Table 5.13 note, p351); the bigger rows' figures are whole.
		const sized = factor < 1 ? Math.ceil(pounds * factor - 1e-9) : Math.round(pounds * factor * 10) / 10;
		return legged ? Math.ceil(sized * LEGGED_CARRY.factor) : sized;
	});
	return { light, medium, heavy, extreme };
}

/**
 * What a character can lift and shift, from the maximum heavy load (p219):
 * that much over the head; twice it to the waist, moving then only 5 ft. a full
 * action without the Dex bonus to Defense; five times it pushed or dragged, twice
 * that in good conditions and half in poor ones; and rubble cleared each minute,
 * five times it by hand or twice that with a shovel.
 * @param {number} heavy The maximum heavy load, in pounds.
 * @returns {{overHead: number, offGround: number, pushDrag: number, pushDragGood: number, pushDragPoor: number,
 *   rubble: number, rubbleShovel: number}} Pounds; the rubble's a minute.
 */
export function liftLimits(heavy) {
	const pushDrag = heavy * LIFTING.pushDrag;
	return {
		overHead: heavy, offGround: heavy * LIFTING.offGround, pushDrag, pushDragGood: pushDrag * 2, pushDragPoor: Math.floor(pushDrag / 2),
		rubble: heavy * LIFTING.rubble, rubbleShovel: heavy * LIFTING.rubble * 2
	};
}

/**
 * The multiples of the heavy load p219 gives, a waist lift's crawl, and the loose debris a square holds.
 */
export const LIFTING = Object.freeze({ offGround: 2, pushDrag: 5, rubble: 5, waistFeet: 5, squareRubble: 2000 });

/**
 * The minutes a character takes to clear rubble by hand, or with a shovel (p219): the pounds over the rate a minute,
 * rounded up. A square holds 1 ton of loose debris, so a buried character's square is 2,000 lbs.
 * @param {number} heavy The maximum heavy load, in pounds.
 * @param {object} [options]
 * @param {number} [options.pounds=LIFTING.squareRubble]
 * @param {boolean} [options.shovel=false]
 * @returns {number|null} Null when the character can't shift any.
 */
export function rubbleMinutes(heavy, { pounds = LIFTING.squareRubble, shovel = false } = {}) {
	const rate = Math.max(0, Number(heavy) || 0) * LIFTING.rubble * (shovel ? 2 : 1);
	return rate > 0 ? Math.ceil(Math.max(0, pounds) / rate) : null;
}

/**
 * Table 4.4: Encumbrance Modifiers (p220). An overloaded character can't
 * move at all, not even the bonus 5-ft. step, or throw anything.
 * `throwRange` is what the load takes off a thrown weapon's range increment, null when nothing may be thrown.
 */
export const ENCUMBRANCE = Object.freeze({
	light: { defense: 0, acp: 0, speed: 0, throwRange: 0, condition: "" },
	medium: { defense: -1, acp: -2, speed: -5, throwRange: -5, condition: "" },
	heavy: { defense: -3, acp: -4, speed: -10, throwRange: -10, condition: "" },
	extreme: { defense: -6, acp: -6, speed: -20, throwRange: -20, condition: "vulnerable" },
	overloaded: { defense: -10, acp: -8, speed: null, throwRange: null, condition: "helpless" }
});

/** The least a load leaves a thrown weapon's range increment, in feet. */
export const THROWN_INCREMENT_MIN = 5;

/**
 * A thrown weapon's range increment under a load (Table 4.4, p220): the load's cut, but never under 5 ft. An overloaded
 * character can't throw at all.
 * @param {number|null} base The increment, in feet.
 * @param {string} [load="light"]
 * @returns {number|null} Null when nothing may be thrown; the base unchanged when it's unknown.
 */
export function thrownIncrement(base, load = "light") {
	const cut = (ENCUMBRANCE[load] ?? ENCUMBRANCE.light).throwRange;
	if (cut === null) return null;
	if (!(base > 0) || !cut) return base;
	return Math.max(THROWN_INCREMENT_MIN, base + cut);
}

/**
 * The pounds an item counts for encumbrance underwater: its `underwaterWeight` effect (a diving hardsuit's 8 lbs., p286).
 * @param {object[]} rules The item's rules.
 * @returns {number|null} Null when it has none.
 */
export function underwaterWeightOf(rules) {
	const values = (rules ?? []).filter((rule) => rule.kind === "effect" && rule.key === "underwaterWeight")
		.map((rule) => Number(rule.value)).filter((value) => Number.isFinite(value) && value >= 0);
	return values.length ? Math.min(...values) : null;
}

/**
 * What one of an item weighs in the load (p219): its own weight, or, worn underwater, its `underwaterWeight` (a diving
 * hardsuit's thrusters, p286).
 * @param {{weight: number, worn?: boolean, underwaterWeight?: number|null}} item
 * @param {boolean} underwater The carrier is underwater.
 * @returns {number}
 */
export function carriedWeightOf(item, underwater) {
	const lighter = item.underwaterWeight;
	return underwater && item.worn && typeof lighter === "number" && Number.isFinite(lighter) ? lighter : item.weight;
}

/**
 * What an item adds to the load when it's carried (p219–220): all of them, each at carriedWeightOf, or null for gear
 * that's never carried (a vehicle, a kit that stays put).
 * @param {{type: string, portable?: boolean, weight: number, quantity: number, worn?: boolean, underwaterWeight?: number|null}} item
 * @param {boolean} underwater The carrier is underwater.
 * @returns {number|null}
 */
export function loadWeightOf(item, underwater) {
	if (item.type === "vehicle" || item.portable === false) return null;
	return carriedWeightOf(item, underwater) * item.quantity;
}

/**
 * The load a weight makes for a Strength score.
 * @param {number} strength
 * @param {number} weight Pounds carried.
 * @param {string} [size="M"] The carrier's Size letter.
 * @param {object} [options] carryingCapacity's: `legs`.
 * @returns {string} One of LOADS.
 */
export function loadFor(strength, weight, size = "M", options = {}) {
	const capacity = carryingCapacity(strength, size, options);
	return LOADS.find((load) => load === "overloaded" || weight <= capacity[load]);
}

/** Armor types from the Type column: partial, moderate, full (p227, p286). */
export const ARMOR_TYPES = Object.freeze({ P: "partial", M: "moderate", F: "full" });

/** Each type's Damage save (p286). */
export const ARMOR_SAVES = Object.freeze({ P: 8, M: 12, F: 16 });

/**
 * @typedef {object} ArmorPiece  A piece of armor or protective gear, with the numbers its model reads from the printed columns.
 * @property {string} type        P, M, F or "".
 * @property {{melee: number, ranged: number}} [dr]
 * @property {{type: string, value: number|"all"}[]} [resistances]
 * @property {number} [defense]
 * @property {number} [acp]
 * @property {number} [speed]
 * @property {boolean} [helmet]
 */

/**
 * A piece of armor or protective gear with Table 4.14's upgrades installed
 * (p287–288). Their DR and resistances add to the piece's. Their Defense,
 * armor check and Speed modifiers adjust its own, but never turn a penalty
 * into a bonus: personal tailoring's +1 takes a –1 penalty to +0, not +1.
 * @param {ArmorPiece} piece
 * @param {ArmorPiece[]} upgrades
 * @returns {ArmorPiece}
 */
export function upgradedPiece(piece, upgrades) {
	const adjust = (base = 0, change = 0) => (base > 0 ? base + change : Math.min(0, base + change));
	return upgrades.reduce((result, upgrade) => ({
		...result,
		dr: { melee: (result.dr?.melee ?? 0) + (upgrade.dr?.melee ?? 0), ranged: (result.dr?.ranged ?? 0) + (upgrade.dr?.ranged ?? 0) },
		resistances: [...(result.resistances ?? []), ...(upgrade.resistances ?? [])],
		defense: adjust(result.defense, upgrade.defense),
		acp: adjust(result.acp, upgrade.acp),
		speed: adjust(result.speed, upgrade.speed)
	}), piece);
}

/**
 * What a piece of protective gear's DR may be held to (the `drOnly` effect's `against`): attacks at the eyes or head,
 * which every Called Shot is taken for (tactical glasses, p235, p287; M137), or at the eyes alone, which the GC
 * applies (tactical goggles, p287).
 */
export const DR_ONLY = Object.freeze(["calledShot", "eyes"]);

/**
 * Worn armor and protective gear together (p286). DR and resistances stack,
 * though a helmet's DR counts only over partial, moderate or full armor.
 * Defense and armor check penalties don't stack with each other or with
 * encumbrance: only the worst of each applies (p220). A shield's Defense
 * bonus adds. Speed penalties from armor add up (p227). A helmet's armor
 * check penalty applies to checks with the Vision tag instead (Table 4.14
 * note, p235). A Called Shot asks for the heaviest armor type worn, and
 * whether a helmet is (p357).
 * @param {ArmorPiece[]} pieces What's worn.
 * @param {string} [load="light"] The load carried, one of LOADS.
 * @returns {{dr: {melee: number, ranged: number}, resistances: Record<string, number|"all">, defense: number, acp: number,
 *   vision: number, speed: number|null, armored: boolean, armorType: string, helmet: boolean, calledShotDr: {melee: number, ranged: number}}}
 */
export function wornProtection(pieces, load = "light") {
	const armored = pieces.some((piece) => piece.type in ARMOR_TYPES);
	const order = Object.keys(ARMOR_TYPES);
	const armorType = pieces.reduce((worst, piece) => (!piece.helmet && order.indexOf(piece.type) > order.indexOf(worst) ? piece.type : worst), "");
	const dr = { melee: 0, ranged: 0 };
	const resistances = {};
	let bonus = 0;
	let worstDefense = ENCUMBRANCE[load]?.defense ?? 0;
	let worstAcp = ENCUMBRANCE[load]?.acp ?? 0;
	let vision = 0;
	let speed = 0;
	// Gear whose DR counts only against attacks at the eyes or head stays out of the total: a Called Shot meets it alone
	// (tactical glasses, p235, p287; M137).
	const calledShotDr = { melee: 0, ranged: 0 };
	// Any piece whose Notice/Search DC is "obvious" (p227; Bloodstain Resistant, p203; F-091).
	const obvious = pieces.some((piece) => Boolean(piece.obvious));
	for (const { helmet, dr: reduction, resistances: resists = [], defense = 0, acp = 0, speed: slow = 0, drOnly = "" } of pieces) {
		if (reduction && drOnly === "calledShot") {
			calledShotDr.melee += reduction.melee;
			calledShotDr.ranged += reduction.ranged;
		} else if (reduction && drOnly === "eyes") {
			// Tactical goggles' DR counts only against attacks at the eyes (p287). A Called Shot names no part of the body
			// (p357), so it stays out of both totals and the GC applies it to an attack aimed there.
		} else if (reduction && (!helmet || armored)) {
			dr.melee += reduction.melee;
			dr.ranged += reduction.ranged;
		}
		for (const { type, value } of resists) {
			const current = resistances[type] ?? 0;
			resistances[type] = value === "all" || current === "all" ? "all" : current + value;
		}
		if (defense > 0) bonus += defense;
		else worstDefense = Math.min(worstDefense, defense);
		if (helmet) vision = Math.min(vision, acp);
		else worstAcp = Math.min(worstAcp, acp);
		speed += slow;
	}
	const loadSpeed = ENCUMBRANCE[load]?.speed;
	return {
		dr,
		resistances,
		defense: bonus + worstDefense,
		acp: worstAcp,
		vision,
		speed: loadSpeed === null ? null : speed + (loadSpeed ?? 0),
		armored,
		armorType,
		helmet: pieces.some((piece) => piece.helmet),
		obvious,
		calledShotDr
	};
}

/**
 * Table 4.66: Gadget Housings (p280), by Size letter: how many mechanisms a
 * housing holds, the Knowledge DC to recognize the gadget, and a Damage save
 * for housings that don't list one. Each Mechanism beyond the first lowers
 * the Knowledge DC by 2.
 */
export const GADGET_HOUSINGS = Object.freeze({
	N: { mechanisms: 1, knowledgeDc: 42, save: 1 },
	F: { mechanisms: 1, knowledgeDc: 40, save: 2 },
	D: { mechanisms: 2, knowledgeDc: 38, save: 4 },
	T: { mechanisms: 2, knowledgeDc: 36, save: 6 },
	S: { mechanisms: 3, knowledgeDc: 34, save: 8 },
	M: { mechanisms: 3, knowledgeDc: 32, save: 10 },
	L: { mechanisms: 4, knowledgeDc: 30, save: 12 },
	H: { mechanisms: 4, knowledgeDc: 28, save: 14 },
	G: { mechanisms: 5, knowledgeDc: 26, save: 16 },
	C: { mechanisms: 5, knowledgeDc: 24, save: 18 },
	E: { mechanisms: 6, knowledgeDc: 22, save: 20 },
	V: { mechanisms: 6, knowledgeDc: 20, save: 22 }
});

/**
 * A gadget's Knowledge DC with some number of Mechanisms installed (p280).
 * @param {string} size A Size letter.
 * @param {number} mechanisms
 * @returns {number|null} Null for a Size with no housing row.
 */
export function gadgetKnowledgeDc(size, mechanisms) {
	const housing = GADGET_HOUSINGS[size];
	return housing ? housing.knowledgeDc - 2 * Math.max(0, mechanisms - 1) : null;
}

/** Gear categories whose items come with upgrades: Security (armor), Vehicles and Weapons (p214). */
export const UPGRADE_CATEGORIES = Object.freeze(["S", "V", "W"]);

/**
 * @typedef {object} OwnedGear   One item an agent owns, as deriveLoadout reads it.
 * @property {string} id
 * @property {string} [name]     As the GC's restricted weapon and gadget lists compare it (p439).
 * @property {string} type       The item type: weapon, armor, gear, kit, mechanism, upgrade, ammunition or vehicle.
 * @property {number} [shoddy]   Dice a Shoddy/Worthless Item event spent on it (p405); 4 makes it worthless.
 * @property {number} caliber
 * @property {string} category   The category its pick counts against, or "".
 * @property {string} source     One of PICK_SOURCES, or "".
 * @property {number} [pickedAt] When the item came to the agent (server time, ms), 0 when unknown.
 * @property {string} [mode]     How its pick was made, one of PICK_MODES.
 * @property {number} weight     Pounds each.
 * @property {number} quantity
 * @property {boolean} carried
 * @property {number} [upgrades]  Upgrades that come with it.
 * @property {number} [gadgetUpgrades] Upgrades its gadget's Upgraded Mechanisms give it as a miniature gear pick (p281).
 * @property {number} [cost]      What an upgrade or a vehicle weapon costs in upgrades.
 * @property {boolean} [vehicleWeapon] A vehicle weapon, bought with Vehicle upgrades rather than a pick (p301).
 * @property {string} [size]      A Size letter, for gadget housings.
 * @property {string} [housing]   A Mechanism's housing: an owned item's id, or a Common Item's name.
 * @property {string} [housingSize] A Mechanism's: its housing's Size letter as entered, for a housing
 *   with none on record (a Common Item, armor) or to overrule the one it has.
 * @property {string} [weapon]    Ammunition's: the owned weapon its stockpiles are for.
 * @property {number} [stockpiles] Ammunition's: extra stockpiles held.
 * @property {{upgrades: number|null, commonItems: number|null}} [ammoCost] Ammunition's cost per stockpile.
 * @property {boolean} [firstStockpile] Ammunition that's one of a weapon's first-stockpile choices.
 * @property {"upgrades"|"commonItems"} [paidWith] What ammunition was paid for with.
 * @property {string} [stockpileAmmo] A weapon's: the owned ammunition its first stockpile was turned into.
 * @property {string} [kit]       A kit's name, e.g. "Forensics Kit".
 * @property {number} [grade]
 * @property {number} [poisonUpgrades] A dart gun's: upgrades spent making its poison Caliber II (p257, p265; M145).
 * @property {{kit: string, grade: number}|null} [alsoKit] Another kit it serves as (First Aid Kit III's Surgery Kit I,
 *   p216; M145).
 * @property {boolean} [portable]
 * @property {string} [installedIn] The owned item an upgrade is installed in.
 * @property {string} [includedWith] The owned item it came with, as one of its `includes`: no pick or Caliber limit of its own.
 * @property {boolean} [worn]     Armor, or an armor upgrade with a slot, being worn, with the numbers read from its columns below.
 * @property {number|null} [underwaterWeight] Pounds it counts in the load while worn underwater (a diving hardsuit, p286).
 * @property {string} [slot]      An armor slot; an armor upgrade without one is installed in another piece.
 * @property {string} [armorType]
 * @property {{melee: number, ranged: number}} [dr]
 * @property {boolean} [unbuckled] Armor unbuckled in a grapple, its DR as worn halved (p359).
 * @property {boolean} [reputationOnly] Bought only with Reputation or Net Worth, at its own cost (p227; M120).
 * @property {boolean} [traumaPlates] Armor that accepts trauma plates (Table 4.13 **, p235; M120).
 * @property {number} [optionUpgrades] Upgrades its chosen options cost: a tractor-trailer's sleeper cab and trailers
 *   (Table 4.19 *, p240; M120).
 * @property {{type: string, value: number|"all"}[]} [resistances]
 * @property {number} [defense]
 * @property {number} [acp]
 * @property {number} [speed]
 */

/** The item types bought with upgrades rather than picks (p214, p322). */
export const UPGRADE_TYPES = Object.freeze(["upgrade", "ammunition"]);

/** The item types a pick buys (p214). */
export const PICKED_TYPES = Object.freeze(GEAR_TYPES.filter((type) => !UPGRADE_TYPES.includes(type)));

/**
 * Whether a pick buys this gear on its own: one of PICKED_TYPES, Caliber I or
 * more, and no vehicle weapon (p214, p301).
 * @param {{type: string, system: {caliber?: number, category?: string}}} entry
 * @returns {boolean}
 */
export const isPickable = ({ type, system }) => PICKED_TYPES.includes(type) && system.caliber >= 1
	&& !(type === "weapon" && system.category === "vehicle");

/**
 * A name as the GC's restricted weapon and gadget lists compare it (p439): case and spacing don't matter.
 * @param {string} name
 * @returns {string}
 */
export const restrictedName = (name) => String(name ?? "").trim().replace(/\s+/g, " ").toLowerCase();

/**
 * An owned weapon as the Available For tests read it (module/rules/gear-fit.js).
 * @param {OwnedGear} item
 * @returns {import("./gear-fit.js").FitWeapon}
 */
const fitWeapon = (item) => ({
	name: item.name ?? "", category: item.weaponCategory ?? "", subCategory: item.subCategory ?? "", qualityList: item.qualityList ?? [],
	hands: item.hands ?? null, sizeCategory: item.size ?? "", fireModes: item.fireModes ?? [], ammoOptions: item.ammoOptions ?? [],
	errorRange: item.errorRange ?? null, locations: item.locations ?? null
});

/**
 * Upgrades, ammunition and vehicle weapons cost upgrades rather than picks
 * (p214, p301, p322).
 * @param {OwnedGear} item
 * @returns {boolean}
 */
const boughtWithUpgrades = (item) => UPGRADE_TYPES.includes(item.type) || Boolean(item.vehicleWeapon);

/* -------------------------------------------- */
/*  What feats and abilities add to the picks     */
/* -------------------------------------------- */

/**
 * The class tables' picks with Extra Gear's: 1 more in each category named, every Intel Phase (p199).
 * @param {Record<string, number>} classPicks
 * @param {string[]} [extra] Category letters (module/rules/gear-feats.js pickFeatures).
 * @returns {Record<string, number>}
 */
export function withExtraPicks(classPicks, extra = []) {
	const picks = { ...classPicks };
	for (const letter of extra ?? []) if (CATEGORY_LETTERS.includes(letter)) picks[letter] = (picks[letter] ?? 0) + 1;
	return picks;
}

/**
 * Table 4.2's Possessions with Favored Gear's, each an extra one of ⅓ the career level's Caliber at most (p199), and the
 * feats' Possessions of one kind (Bug Basics, Poison Basics, Superior Documentation, p210–211).
 * @param {{count: number, caliber: number}[]} slots
 * @param {{favored?: number, favoredCaliber?: number, kindPossessions?: {count: number, caliber: number, kind: string}[]}|null} [features]
 *   pickFeatures's.
 * @returns {{count: number, caliber: number, kind?: string}[]}
 */
export function withFavoredGear(slots, features) {
	const count = Math.max(0, Math.trunc(features?.favored ?? 0) || 0);
	const kinds = features?.kindPossessions ?? [];
	if (!count && !kinds.length) return slots;
	return [
		...slots,
		...(count ? [{ count, caliber: Math.min(MAX_PICK_CALIBER, Math.max(1, features.favoredCaliber ?? 1)) }] : []),
		...kinds.map((slot) => ({ ...slot, caliber: Math.min(MAX_PICK_CALIBER, slot.caliber) }))
	];
}

/**
 * How many mission picks taken a Caliber higher go beyond what the feats and abilities allow (p39, p51, p52, p74, p80):
 * an allowance held to some weapon proficiencies first (Big Stick's, those its Weapon Specialist chose, p51; F-288),
 * then a category's own, then those for any category.
 * @param {(string|{category: string, proficiency?: string})[]} picks The raised picks: their category letters, or
 *   their letters and a weapon's proficiency.
 * @param {{category: string, picks: number, proficiencies?: string[]}[]} [allowed] pickFeatures's `caliberUp`; "" is any
 *   category. One naming proficiencies takes only a weapon of one of them.
 * @returns {number}
 */
export function raisedPicksOver(picks, allowed = []) {
	const slots = (allowed ?? []).map(({ category, picks: count, proficiencies }) => ({
		category: category ?? "", left: Math.max(0, Math.trunc(count) || 0),
		proficiencies: Array.isArray(proficiencies) ? proficiencies : typeof proficiencies === "string" && !proficiencies.startsWith("@") ? [proficiencies] : null,
		held: typeof proficiencies === "string" && proficiencies.startsWith("@")
	}));
	// Held to proficiencies first, so a plain allowance stays for what they don't cover; any category last.
	const order = [...slots.filter((slot) => slot.proficiencies), ...slots.filter((slot) => !slot.proficiencies && slot.category), ...slots.filter((slot) => !slot.category)];
	let over = 0;
	for (const pick of picks) {
		const { category, proficiency = "" } = typeof pick === "string" ? { category: pick } : pick;
		const slot = order.find((each) => each.left > 0 && !each.held && (!each.category || each.category === category)
			&& (!each.proficiencies || each.proficiencies.includes(proficiency)));
		if (slot) slot.left--;
		else over++;
	}
	return over;
}

/**
 * Whether one more mission pick may be taken a Caliber higher (p39, p51, p52, p74, p80; F-202): it and those taken
 * already fit what the feats and abilities allow (raisedPicksOver).
 * @param {{allowed: object[], taken: {category: string, proficiency?: string}[]}|null|undefined} raised deriveLoadout's.
 * @param {{category: string, proficiency?: string}} pick
 * @returns {boolean}
 */
export function raisedPickOpen(raised, pick) {
	if (!raised?.allowed?.length) return false;
	return raisedPicksOver([...(raised.taken ?? []), pick], raised.allowed) === 0;
}

/**
 * The upgrades the raised picks give instead in a Caliber V mission (p39, p52, p74, p80): the starting action dice for
 * each, for that category's mission gear ("" any). Only Security, Vehicle and Weapon gear take upgrades (p214), so a
 * Gadget pick's (Cutting Edge) gives none here.
 * @param {{category: string, picks: number}[]} [allowed]
 * @param {number} startingDice
 * @returns {{categories: Record<string, number>, any: number}}
 */
export function raisedPickUpgrades(allowed = [], startingDice = 0) {
	const dice = Math.max(0, Math.trunc(startingDice) || 0);
	const categories = {};
	let any = 0;
	for (const { category, picks } of allowed ?? []) {
		const count = Math.max(0, Math.trunc(picks) || 0) * dice;
		if (!category) any += count;
		else if (UPGRADE_CATEGORIES.includes(category)) categories[category] = (categories[category] ?? 0) + count;
	}
	return { categories, any };
}

/**
 * What each pick a feat or ability would raise gives at Caliber V, for the Gear tab to say (p39, p52, p74, p79, p80;
 * F-225): the starting action dice in upgrades for each pick of Security, Vehicle or Weapon gear, or of any category;
 * none for a category whose gear takes no upgrades (p214), such as Executive Decision's Resources.
 * @param {{category: string, picks: number}[]} [allowed]
 * @param {number} startingDice
 * @returns {{category: string, takes: boolean, upgrades: number}[]} `takes`: whether the category's gear takes upgrades.
 */
export function raisedPickNotes(allowed = [], startingDice = 0) {
	const dice = Math.max(0, Math.trunc(startingDice) || 0);
	return (allowed ?? []).filter((entry) => Math.trunc(entry?.picks) > 0).map(({ category = "", picks }) => {
		const takes = !category || UPGRADE_CATEGORIES.includes(category);
		return { category: category ?? "", takes, upgrades: takes ? Math.trunc(picks) * dice : 0 };
	});
}

/** deriveLoadout's mission picks against the class codes and Charisma (p220–221), with their warnings. */
function missionPickCounts({ inventory, picked, classPicks, chaMod, allegiance, stored, pickCaliber, burned, noMissionGear, restrictions, longTerm }, warning) {
	const unassigned = picked.filter((item) => !item.category).length;
	if (unassigned) warning("spycraft.warnings.pickCategory", { count: unassigned });
	const used = {};
	for (const key of new Set(picked.map((item) => item.category).filter(Boolean))) {
		used[key] = picksUsed(picked.filter((item) => item.category === key));
		// Big budget past Caliber V: each pick also brings a Caliber I item of its kind (p408).
		if (pickCaliber > MAX_PICK_CALIBER) used[key] = bigBudgetPicks(used[key], picksUsed(picked.filter((item) => item.category === key && item.caliber > 1)));
	}
	// Shoe string below Caliber I: the picks are lost (p410). A burned agent has no mission gear at all (p442).
	const picksLost = pickCaliber < 1 || burned || noMissionGear;
	if (pickCaliber < 1) warning("spycraft.warnings.picksLost");
	// A personal lieutenant gains no mission gear either (p206).
	if (burned || noMissionGear) {
		const held = inventory.filter((item) => MISSION_SOURCES.includes(item.source)).length;
		if (burned) warning("spycraft.warnings.burned", { count: held });
		else if (held) warning("spycraft.warnings.lieutenant.gear", { count: held });
	}
	const counts = missionPicks({
		classPicks: picksLost ? {} : classPicks,
		chaMod: picksLost ? Math.min(0, chaMod) : chaMod,
		allegiance,
		used,
		reserve: stored.reserve.picks,
		teamPick: stored.teamPick,
		trades: stored.upgradeTrades,
		restricted: picksLost ? {} : { picks: restrictions?.picks ?? 0, categories: restrictions?.categories ?? {} }
	});
	// Under Long-Term Gear the picks brought are held to their total alone, whatever their categories (p224).
	const picks = longTerm ? {
		...counts,
		categories: counts.categories.map((category) => ({ ...category, over: 0 })),
		over: counts.total.spent > counts.total.allowed
	} : counts;
	if (picks.over) warning("spycraft.warnings.picksOver", { allowed: picks.total.allowed });
	if (picks.restricted.taken) warning("spycraft.warnings.picksRestricted", { count: picks.restricted.taken });
	return picks;
}

/** deriveLoadout's ids of the mission gear outside what the GC allowed (p439), and the picks whose mode their table doesn't offer. */
function restrictedGear(inventory, picked, restrictions, warning) {
	// Only the weapons or Mechanisms the GC allowed may be taken on the mission, however they came (p439).
	const outside = (type, names) => (names ? inventory.filter((item) => MISSION_SOURCES.includes(item.source) && item.type === type
		&& !names.includes(restrictedName(item.name))).map((item) => item.id) : []);
	const restricted = [...outside("weapon", restrictions?.weapons ?? null), ...outside("mechanism", restrictions?.gadgets ?? null)];
	if (restricted.length) warning("spycraft.warnings.restrictedOptions", { count: restricted.length });
	// Split picks come only from the tables that list them, and trading down only where there are upgrades (p214, p228).
	// The three-way split is Table 4.10's alone, so only Mechanisms come from it (p231).
	const wrongMode = picked.filter((item) => (item.mode === "split" && !SPLIT_PICK_CATEGORIES.includes(item.category))
		|| (item.mode === "split3" && (item.category !== TRIPLE_SPLIT.category || item.type !== "mechanism"))
		|| (item.mode === "down" && !UPGRADE_CATEGORIES.includes(item.category))).length;
	if (wrongMode) warning("spycraft.warnings.pickModeCategory", { count: wrongMode });
	return restricted;
}

/** deriveLoadout's ids of the gear above its Caliber limit or the Faction's Tools (p221, p223), with the other Caliber warnings. */
function caliberProblems({ counted, picked, missionCaliber, peakCaliber, caliberFellAt, caliberV, toolLimits, featPicks, longTerm }, warning) {
	// Mission gear can't be above the mission's Caliber, or 1 above it for the team pick (p221); an
	// item from a split pick or one traded down sits lower still (p214, p228).
	// Gear picked before the Caliber fell stays (p223): its limit is the mission's highest Caliber. Gear picked since
	// reaches only the Caliber now.
	const pickedSinceFall = (item) => caliberFellAt > 0 && (Number(item.pickedAt) || 0) > caliberFellAt;
	const baseLimit = (item) => (pickedSinceFall(item) ? missionCaliber : Math.max(missionCaliber, peakCaliber));
	const caliberLimit = (item) => (item.source === "team" ? teamPickCaliber(baseLimit(item))
		: pickModeCaliber(item.source === "mission" ? item.mode ?? "" : "", baseLimit(item)));
	// The mission bundle is the GC's to fill with any gear pick (p431), so neither limit reaches it.
	// Nor is gear an agent owns under Long-Term Gear, whose count of picks is its only limit (p224).
	// An item only Reputation or Net Worth buys sits past the Calibers, at a cost of its own (p227): bought that way,
	// neither limit reaches it.
	const boughtOutright = (item) => Boolean(item.reputationOnly) && item.source === "reputation";
	const heldToLimits = (item) => !longTerm && LIMITED_SOURCES.includes(item.source) && item.source !== "bundle" && !boughtOutright(item);
	const over = counted.filter((item) => heldToLimits(item) && item.caliber > caliberLimit(item));
	const tooHigh = over.map((item) => item.id);
	if (tooHigh.length) warning("spycraft.warnings.caliberOver", { count: tooHigh.length, caliber: Math.min(...over.map(baseLimit)) });
	// Picks taken a Caliber higher only as the feats and abilities allow, and none at Caliber V, where they give
	// upgrades instead (p39, p52, p74, p80).
	const raised = raisedPicksOver(picked.filter((item) => item.mode === "up").map((item) => ({ category: item.category, proficiency: item.proficiency ?? "" })),
		caliberV ? [] : featPicks?.caliberUp);
	if (raised) warning("spycraft.warnings.raisedPicksOver", { count: raised });
	// Nor above what the Faction's Tools make available in its category (p221).
	const outsideTools = toolLimits ? counted.filter((item) => heldToLimits(item) && item.category
		&& item.caliber > toolLimit(toolLimits, item.category)).map((item) => item.id) : [];
	if (outsideTools.length) warning("spycraft.warnings.toolsOver", { count: outsideTools.length });
	tooHigh.push(...outsideTools.filter((id) => !tooHigh.includes(id)));
	// What only Reputation or Net Worth buys can't come from a pick, a Request, Possessions or Lifestyle (p227). The GC's
	// bundle may hold anything (p431), and under Long-Term Gear what was bought is kept and brought (p224). A free pick
	// that names it hands it out itself (Eye in the Sky, the Playboy, Trap Door, p26, p38, p50; F-197, F-326).
	const standingOnly = longTerm ? [] : counted.filter((item) => item.reputationOnly && item.source && !["reputation", "bundle", "origin", KEPT_SOURCE].includes(item.source));
	if (standingOnly.length) {
		warning("spycraft.warnings.standingOnly", { count: standingOnly.length, names: standingOnly.map((item) => item.name ?? "").filter(Boolean).join(", ") });
	}
	return tooHigh;
}

/** deriveLoadout's personal vehicles against Lifestyle (Table 4.1, p218): only vehicles, none above its Caliber; null when Lifestyle isn't given. */
function lifestyleVehicles(counted, lifestyle, warning) {
	if (lifestyle === null) return null;
	const limit = personalVehicles(lifestyle);
	const held = counted.filter((item) => item.source === "lifestyle");
	// The options taken from lower Lifestyles can't be identical (Table 4.1 *), so each vehicle needs a Caliber of
	// its own among those on offer.
	const owned = held.filter((item) => item.type === "vehicle").map((item) => item.caliber);
	const places = limit.calibers.map((caliber) => ({ count: 1, caliber }));
	const { unplaced } = fitPossessions(places, owned);
	const over = held.length - (owned.length - unplaced);
	// `room` is the best Caliber one more vehicle could have: 0 once every place is taken. What picks a vehicle reads
	// it (the builder's gear step), since the places left aren't all of the best Caliber.
	const room = unplaced ? 0 : possessionRoom(places, owned);
	if (over) warning("spycraft.warnings.lifestyleVehicleOver", { count: over, allowed: limit.count, caliber: limit.caliber });
	return { allowed: limit.count, caliber: limit.caliber, calibers: limit.calibers, held: held.length, over, room };
}

/** What deriveLoadout's gear charges in upgrades, each in its host item, and the Common Items its ammunition takes (p214, p301, p322). */
function upgradeCharges(counted, inventory, byId) {
	// What upgrades pay for (p214, p301, p322): upgrades and vehicle weapons, in the item they're
	// installed in; ammunition's extra stockpiles, in the weapon they're for; and turning a weapon's
	// first stockpile into other ammunition, in that weapon. Ammunition paid in Common Items takes
	// this mission's Common Items instead.
	const charges = [];
	let ammoItems = 0;
	// What came with another item costs nothing of its own here either: a motorcycle's racing helmet takes no upgrade.
	for (const item of counted) {
		if (item.type === "ammunition") {
			// A vehicle weapon's reloads with no listed cost are 1 upgrade a stockpile (Table 4.29 *, p251; M119).
			const vehicleWeapon = byId.get(item.weapon ?? "")?.weaponCategory === "vehicle";
			const price = (stockpiles, conversions) => ammunitionCost({
				cost: item.ammoCost ?? { upgrades: null, commonItems: null }, stockpiles, conversions,
				firstStockpile: Boolean(item.firstStockpile), paidWith: item.paidWith, fallback: vehicleWeapon ? VEHICLE_RELOAD.upgrades : 0
			});
			const extra = price(item.stockpiles ?? 0, 0);
			ammoItems += extra.commonItems;
			if (extra.upgrades) charges.push({ host: item.weapon ?? "", category: item.category, cost: extra.upgrades });
			for (const weapon of inventory.filter((other) => other.type === "weapon" && other.stockpileAmmo === item.id)) {
				const conversion = price(0, 1);
				ammoItems += conversion.commonItems;
				if (conversion.upgrades) charges.push({ host: weapon.id, category: item.category, cost: conversion.upgrades });
			}
		} else if (boughtWithUpgrades(item) && item.cost) {
			// A Tuxedo liner takes personal tailoring at half cost (p287).
			const host = item.installedIn ? byId.get(item.installedIn) : null;
			charges.push({ host: item.installedIn ?? "", category: item.category, cost: item.type === "upgrade" ? installedCost(item, host) : item.cost });
		}
		// A tractor-trailer's sleeper cab and each trailer it tows take 1 of its upgrades (Table 4.19 *, p240).
		if (item.type === "vehicle" && item.optionUpgrades > 0) charges.push({ host: item.id, category: item.category, cost: item.optionUpgrades });
		// A melee weapon scaled for a Large character costs 1 more upgrade (p302).
		if (item.type === "weapon" && item.scale === "large") charges.push({ host: item.id, category: item.category, cost: LARGE_SCALE_UPGRADES });
		// A dart gun whose poison was made Caliber II spends its upgrade on it (p257, p265; M145).
		if (item.type === "weapon" && item.poisonUpgrades > 0) charges.push({ host: item.id, category: item.category, cost: item.poisonUpgrades });
	}
	return { charges, ammoItems };
}

/** deriveLoadout's upgrades, by category and by item, against what the charges use (p214). */
function upgradeBudgets({ charges, inventory, byId, missionCaliber, caliberV, featPicks, startingDice, stored }, warning) {
	// Upgrades (p214): an item's own upgrades, and those a pick traded down brings with it, go
	// only on that item. Picks traded for upgrades give 2 × Caliber of the category's, for
	// anything in it: whatever an item's own don't cover, and upgrades not installed yet.
	// Armor and protective gear traded down always brings 2 (Table 4.13, p234–235). A miniature gear pick takes up to 3
	// more for each Upgraded Mechanism in its Housing (p281; M122).
	const ownUpgrades = (item) => (item.upgrades ?? 0) + (item.gadgetUpgrades ?? 0)
		+ (item.source === "mission" && item.mode === "down" ? tradeDownUpgrades(missionCaliber, item.type) : 0);
	const itemUpgrades = {};
	const pooled = {};
	for (const { host, category, cost } of charges) {
		const target = byId.get(host);
		if (!target) {
			pooled[category] = (pooled[category] ?? 0) + cost;
			continue;
		}
		itemUpgrades[host] ??= { allowed: ownUpgrades(target), used: 0, category };
		itemUpgrades[host].used += cost;
	}
	for (const item of inventory) {
		if (!itemUpgrades[item.id] && ownUpgrades(item) && !boughtWithUpgrades(item)) {
			itemUpgrades[item.id] = { allowed: ownUpgrades(item), used: 0, category: item.category };
		}
	}
	for (const entry of Object.values(itemUpgrades)) {
		const beyond = Math.max(0, entry.used - entry.allowed);
		if (beyond) pooled[entry.category] = (pooled[entry.category] ?? 0) + beyond;
	}
	// At Caliber V, a pick a feat would raise gives the starting action dice in upgrades instead (p39, p52, p74).
	const bonusUpgrades = caliberV ? raisedPickUpgrades(featPicks?.caliberUp, startingDice) : { categories: {}, any: 0 };
	const upgrades = Object.fromEntries(UPGRADE_CATEGORIES.map((key) => {
		const traded = (stored.upgradeTrades[key] ?? 0) * upgradesPerPick(missionCaliber);
		const bonus = bonusUpgrades.categories[key] ?? 0;
		const entries = Object.values(itemUpgrades).filter((entry) => entry.category === key);
		const own = entries.reduce((sum, entry) => sum + entry.allowed, 0);
		const used = entries.reduce((sum, entry) => sum + entry.used, 0)
			+ charges.filter((charge) => charge.category === key && !byId.has(charge.host)).reduce((sum, charge) => sum + charge.cost, 0);
		return [key, { allowed: own + traded + bonus, used, traded, bonus, over: (pooled[key] ?? 0) > traded + bonus }];
	}));
	// Those for any category (Gear Prep) cover what's over in all of them together.
	const short = Object.entries(upgrades).reduce((sum, [key, entry]) => sum + Math.max(0, (pooled[key] ?? 0) - entry.traded - entry.bonus), 0);
	if (bonusUpgrades.any && short <= bonusUpgrades.any) for (const entry of Object.values(upgrades)) entry.over = false;
	for (const entry of Object.values(itemUpgrades)) {
		entry.over = entry.used > entry.allowed && Boolean(upgrades[entry.category]?.over ?? true);
		delete entry.category;
	}
	const overUpgrades = Object.entries(upgrades).filter(([, entry]) => entry.over).map(([key]) => key);
	if (overUpgrades.length) warning("spycraft.warnings.upgradesOver", { categories: overUpgrades.join(", ") });
	return { upgrades, itemUpgrades };
}

/** deriveLoadout's warnings for upgrades and ammunition that don't go where they're installed (p214, p234–235, p304, p317). */
function installWarnings(inventory, byId, vehicleProblems, warning) {
	// An upgrade or ammunition goes only on a weapon its Available For allows (Tables 4.60, 4.62): its kind, and the
	// qualities it must have or lack, such as a suppressor on a threaded barrel (p304). The weapon's own upgrades count:
	// a threaded barrel gives it the quality. None goes on an explosive or a launcher (p317).
	for (const item of inventory) {
		const hostId = item.type === "upgrade" ? item.installedIn : item.type === "ammunition" ? item.weapon : "";
		const host = hostId ? byId.get(hostId) : null;
		if (host?.type !== "weapon") continue;
		const data = { upgrade: item.name ?? "", weapon: host.name ?? "" };
		// A bow with an optic mount takes any 1 firearm optics upgrade (p319); the locations check below holds it to 1.
		if (item.type === "upgrade" && opticMountTakes(item, fitWeapon(host))) continue;
		if (item.type === "upgrade" && upgradeBarred(host.weaponCategory, item, host.qualityList)) {
			warning("spycraft.warnings.upgradeBarred", data);
			continue;
		}
		// A limited upgrades weapon has no rail, optic or underbarrel location but for what came with it (LUG; F-063).
		if (item.type === "upgrade" && limitedUpgradeBarred(item, host)) {
			warning("spycraft.warnings.upgradeLimited", { ...data, location: item.location });
			continue;
		}
		const fit = weaponFit(item.availableFor, fitWeapon(host));
		if (!fit || fit.fits) continue;
		if (fit.reason === "quality" && fit.missing.length) warning("spycraft.warnings.upgradeQuality", { ...data, qualities: fit.missing.join(", ") });
		else if (fit.reason === "quality") warning("spycraft.warnings.upgradeBarredQuality", { ...data, qualities: fit.barred.join(", ") });
		else warning("spycraft.warnings.upgradeFit", { ...data, availableFor: item.availableFor });
	}
	// Trauma plates go only in the armors Table 4.13 marks for them (p234–235, p288).
	for (const item of inventory) {
		if (item.type !== "upgrade" || !isTraumaPlates(item.name)) continue;
		const host = item.installedIn ? byId.get(item.installedIn) : null;
		if (host && !host.traumaPlates) warning("spycraft.warnings.traumaPlates", { upgrade: item.name ?? "", armor: host.name ?? "" });
	}
	// Each upgrade goes in an item once, unless its entry says otherwise (p214). A second weatherproofing is the
	// vehicle checks' to report (p299).
	const twice = new Set(vehicleProblems.misfits.filter((entry) => entry.reason === "twice").map((entry) => restrictedName(upgradeTitle(entry.upgrade))));
	for (const entry of repeatedUpgrades(inventory)) {
		if (twice.has(restrictedName(upgradeTitle(entry.upgrade)))) continue;
		warning("spycraft.warnings.upgradeRepeated", { upgrade: entry.upgrade, host: byId.get(entry.host)?.name ?? "", count: entry.count });
	}
	// Each firearm location takes 1 upgrade (Table 4.80, p317).
	for (const weapon of inventory.filter((item) => item.type === "weapon" && item.locations)) {
		const placed = inventory.filter((item) => item.type === "upgrade" && item.installedIn === weapon.id).map((item) => item.location ?? "");
		// An underbarrel launcher mounted on it takes its underbarrel location (p272; M119).
		const mounted = inventory.filter((item) => item.type === "weapon" && item.mountedOn === weapon.id).length;
		placed.push(...Array(mounted).fill("underbarrel"));
		const flexibleUnderbarrel = (weapon.qualityList ?? []).some((quality) => quality.code === "NUL" && /U/i.test(quality.param ?? ""));
		for (const entry of locationsOverfilled(weapon.locations, placed, { flexibleUnderbarrel })) {
			warning("spycraft.warnings.upgradeLocation", { weapon: weapon.name ?? "", location: entry.location, used: entry.used, allowed: entry.allowed });
		}
	}
}

/** deriveLoadout's worn armor and protective gear, each with the upgrades installed in it (p286–288). */
function protectionWorn(inventory, load, warning) {
	const worn = inventory.filter((item) => ["armor", "upgrade"].includes(item.type) && item.slot && item.worn);
	for (const slot of ONE_A_SLOT) {
		if (worn.filter((item) => item.slot === slot).length > 1) warning("spycraft.warnings.wornTwice", { slot });
	}
	const piece = (item) => ({
		type: item.armorType ?? "", dr: item.dr, resistances: item.resistances, defense: item.defense, acp: item.acp,
		speed: item.speed, helmet: item.slot === "helmet", drOnly: item.drOnly ?? "", obvious: Boolean(item.obvious)
	});
	// Personal tailoring fitted to someone else gives them none of its columns (p287; M146).
	const installed = (host) => inventory.filter((item) => item.type === "upgrade" && !item.slot && item.installedIn === host.id && !item.misfit);
	// Unbuckled armor protects with ½ its DR as worn, the upgrades built into it included, rounded down (p359). A shield
	// that struck gives no DR for 1 full round after, though its Defense bonus stays (p287; M146).
	const asWorn = (item) => {
		const whole = upgradedPiece(piece(item), installed(item).map(piece));
		if (item.drLost) return { ...whole, dr: { melee: 0, ranged: 0 } };
		return item.unbuckled && whole.dr ? { ...whole, dr: unbuckledDr(whole.dr) } : whole;
	};
	// Armor made for one wearer can't be worn by anyone else: a hobbyist's plate harness (p286; M146).
	const misfits = worn.filter((item) => item.type === "armor" && item.misfit);
	for (const item of misfits) warning("spycraft.warnings.madeForOther", { name: item.name ?? "" });
	return wornProtection(worn.filter((item) => !misfits.includes(item)).map(asWorn), load);
}

/** deriveLoadout's best kit of each kind (p215), and which item it is. */
function bestKits(inventory, byId) {
	// The best kit of each kind (p215), and which item it is, for a shoddy kit's error range (p405). A worthless one
	// is no kit at all. A kit that serves as another too counts as both (First Aid Kit III's Surgery Kit I, p216; M145).
	const kits = {};
	const kitItems = {};
	for (const item of inventory) {
		if (item.type !== "kit" || (item.shoddy ?? 0) >= WORTHLESS) continue;
		const serves = [{ kit: item.kit, grade: item.grade ?? 1 }, ...(item.alsoKit?.kit ? [item.alsoKit] : [])];
		for (const { kit, grade = 1 } of serves) {
			if (!kit) continue;
			if (grade > (kits[kit] ?? 0) || (grade === kits[kit] && (item.shoddy ?? 0) < (byId.get(kitItems[kit])?.shoddy ?? 0))) {
				kits[kit] = grade;
				kitItems[kit] = item.id;
			}
		}
	}
	return { kits, kitItems };
}

/** deriveLoadout's gadget housings and the Mechanisms in them, against Table 4.66 (p280). */
function gadgetHousings(inventory, byId, extraMechanisms, warning) {
	// Gadget housings and the Mechanisms in them, against Table 4.66 (p280): owned items by id, and
	// Common Items by name. A Size entered on a Mechanism gives its housing one where none is on
	// record (a Common Item, armor) and overrules the one printed.
	const housings = {};
	for (const item of inventory) {
		if (item.type !== "mechanism" || !item.housing) continue;
		const owned = byId.get(item.housing);
		const key = owned ? owned.id : item.housing;
		housings[key] ??= { count: 0, size: owned?.size ?? "", commonItem: !owned };
		housings[key].count++;
		if (item.housingSize) housings[key].size = item.housingSize;
	}
	// Micro-Miniaturized's 1 more in each (p199).
	for (const entry of Object.values(housings)) entry.max = housingMax(GADGET_HOUSINGS[entry.size]?.mechanisms ?? null, { extraMechanisms });
	const overfull = Object.values(housings).filter((entry) => entry.max !== null && entry.count > entry.max).length;
	if (overfull) warning("spycraft.warnings.housingsOver", { count: overfull });
	const unsized = Object.values(housings).filter((entry) => entry.max === null).length;
	if (unsized) warning("spycraft.warnings.housingsUnsized", { count: unsized });
	return housings;
}

/**
 * @typedef {object} StoredGear  What the agent records by hand.
 * @property {{picks: Record<string, number>, bonusPicks: number, items: number, bonusItems: number}} reserve
 *   Reserve picks per category and Reserve Common Items held back in the Intel Phase, and the
 *   extra ones Caliber rises gave (p221, p223).
 * @property {string} teamPick                        The category given to a team pick, or "".
 * @property {Record<string, number>} upgradeTrades   Picks traded for upgrades, per category.
 * @property {number} commonItems                     Personal Common Items listed.
 * @property {number} missionItems                    This mission's Common Items listed.
 */

/**
 * Everything the Gear tab shows about an agent's gear: mission picks against
 * the class codes and Charisma, the team pick, Possessions against Table 4.2,
 * Common Items and the Reserve, upgrades, weight and load, worn armor and the
 * best kit of each kind. Problems come back as warnings.
 * @param {object} input
 * @param {OwnedGear[]} input.inventory
 * @param {StoredGear} input.stored
 * @param {Record<string, number>} input.classPicks  The class tables' gear picks.
 * @param {number} input.strength
 * @param {string} [input.size="M"]  The agent's Size letter, which scales carrying capacity (p219).
 * @param {number} input.wisdom
 * @param {number} input.wisMod
 * @param {number} input.chaMod
 * @param {"faction"|"freelance"} input.allegiance
 * @param {number} input.missionCaliber
 * @param {number} input.possessions   The Possessions statistic, origin bonuses included.
 * @param {number|null} [input.lifestyle] The Lifestyle statistic, origin bonuses included, which limits the
 *   personal vehicles; without it they aren't checked.
 * @param {Record<string, number>|null} [input.toolLimits] A Faction agent's organization's Tools: the best
 *   Caliber in each category (p221, p396).
 * @param {number} [input.peakCaliber] The highest Caliber the mission reached, which gear picked then may keep (p223).
 * @param {number} [input.caliberFellAt=0] When the Caliber last fell (server time, ms): gear picked after is held to
 *   the mission's Caliber (p223).
 * @param {number} [input.pickCaliber] The mission's Caliber after big budget or shoe string, not held to I–V:
 *   past V each pick brings a Caliber I item too, below I the picks are lost (p408, p410).
 * @param {object} [input.restrictions] The mission's Table 7.8 gear restrictions (p439), from
 *   module/rules/mission.js gearRestrictionEffects: picks taken and the only weapons and Mechanisms allowed.
 * @param {boolean} [input.burned=false] Burned or targeted for liquidation: no mission gear or resources (p442).
 * @param {boolean} [input.noMissionGear=false] A personal lieutenant, who never has mission gear (p206; M96).
 * @param {object|null} [input.featPicks] What feats and abilities add to the picks (module/rules/gear-feats.js pickFeatures).
 * @param {number} [input.startingDice=0] The starting action dice: the upgrades a raised pick gives at Caliber V (p39).
 * @param {number} [input.extraMechanisms=0] Mechanisms a gadget Housing holds beyond Table 4.66's (Micro-Miniaturized, p199).
 * @param {{netWorth: number}|null} [input.longTerm=null] Set for a Freelance agent under Long-Term Gear (p224,
 *   module/rules/long-term-gear.js): the picks brought are held to their total alone, with no Caliber limit; every
 *   Common Item is gained in the Intel Phase; and the gear kept is held to the Net Worth in street value.
 * @param {boolean} [input.underwater=false] The carrier is underwater: worn gear with an `underwaterWeight` counts that
 *   (a diving hardsuit's 8 lbs., p286).
 */
export function deriveLoadout({
	inventory, stored, classPicks: tablePicks, strength, size = "M", wisdom, wisMod, chaMod, allegiance, missionCaliber, possessions, lifestyle = null,
	toolLimits = null, pickCaliber = missionCaliber, peakCaliber = missionCaliber, caliberFellAt = 0, restrictions = null, burned = false,
	noMissionGear = false, featPicks = null, startingDice = 0, extraMechanisms = 0, longTerm = null, underwater = false
}) {
	const warnings = [];
	const warning = (key, data = {}) => warnings.push({ key, data });
	const byId = new Map(inventory.map((item) => [item.id, item]));
	// Extra Gear's pick in its category every Intel Phase (p199).
	const classPicks = withExtraPicks(tablePicks, featPicks?.extraPicks);

	// Mission picks (p220–221), two split items sharing one (p228).
	// What an item came with costs nothing of its own, and isn't held to the limits apart from it.
	const counted = inventory.filter((item) => !item.includedWith || !byId.has(item.includedWith));
	const picked = counted.filter((item) => item.source === "mission" && !boughtWithUpgrades(item));
	const picks = missionPickCounts({ inventory, picked, classPicks, chaMod, allegiance, stored, pickCaliber, burned, noMissionGear, restrictions, longTerm }, warning);
	const restricted = restrictedGear(inventory, picked, restrictions, warning);

	// Picks taken a Caliber higher give upgrades instead at Caliber V (p39, p52, p74, p80).
	const caliberV = missionCaliber >= MAX_PICK_CALIBER;
	const tooHigh = caliberProblems({ counted, picked, missionCaliber, peakCaliber, caliberFellAt, caliberV, toolLimits, featPicks, longTerm }, warning);

	// Possessions (p219).
	const personal = counted.filter((item) => item.source === "possession");
	const fitted = fitPossessions(withFavoredGear(possessionPicks(possessions), featPicks), personal.map(possessionFit));
	if (fitted.unplaced) warning("spycraft.warnings.possessionsOver", { count: fitted.unplaced });

	const vehicles = lifestyleVehicles(counted, lifestyle, warning);

	const { charges, ammoItems } = upgradeCharges(counted, inventory, byId);

	// Common Items and the Reserve (p219–221). Under Long-Term Gear there are no Gear checks, so every Common Item is
	// gained in the Intel Phase (p224): those a Caliber rise gives are chosen then and there, as this mission's.
	const wisdomItems = commonItemAllowance(wisdom);
	const allowance = longTerm ? { ...wisdomItems, mission: wisdomItems.mission + (stored.reserve.bonusItems ?? 0) } : wisdomItems;
	if (longTerm && stored.reserve.items > 0) warning("spycraft.warnings.longTerm.reserveItems", { count: stored.reserve.items });
	// What's kept is held to the Net Worth in street value (p224).
	const keptValue = longTerm ? keptGearValue(inventory.map((item) => ({ source: item.source, price: item.price, quantity: item.quantity }))) : 0;
	const keptOver = Boolean(longTerm) && keptValue > Math.max(0, longTerm.netWorth);
	if (keptOver) warning("spycraft.warnings.longTerm.overNetWorth", { value: keptValue.toLocaleString("en-US"), netWorth: Math.max(0, longTerm.netWorth).toLocaleString("en-US") });
	const missionItems = stored.missionItems + ammoItems;
	if (stored.commonItems > allowance.creation) warning("spycraft.warnings.commonItemsOver", { allowed: allowance.creation });
	if (missionItems > allowance.mission) warning("spycraft.warnings.missionItemsOver", { allowed: allowance.mission });
	// Procure holds 2 more Reserve picks and/or Common Items, even with a Wisdom modifier of +0 or less (p40; F-201).
	const extraHeld = Math.max(0, Math.trunc(featPicks?.reserveHeld ?? 0) || 0);
	const limit = reserveLimit(wisMod) + extraHeld;
	// Utility Belt's extra Reserve Common Items don't count against it (p77).
	const extraItems = Math.max(0, Math.trunc(featPicks?.reserveItems ?? 0) || 0);
	const held = Object.values(stored.reserve.picks).reduce((sum, count) => sum + count, 0) + stored.reserve.items
		- Math.min(stored.reserve.items, extraItems);
	if (held > limit) warning("spycraft.warnings.reserveOver", { limit });

	const { upgrades, itemUpgrades } = upgradeBudgets({ charges, inventory, byId, missionCaliber, caliberV, featPicks, startingDice, stored }, warning);
	const vehicleProblems = vehicleGearProblems(inventory);
	installWarnings(inventory, byId, vehicleProblems, warning);

	// Weight and load (p219–220). Vehicles and kits that stay put aren't carried. Underwater, a worn diving hardsuit counts
	// only 8 lbs. (p286).
	const weight = Math.round(inventory.reduce((sum, item) => sum + (item.carried ? loadWeightOf(item, underwater) ?? 0 : 0), 0) * 10) / 10;
	const load = loadFor(strength, weight, size);

	const protection = protectionWorn(inventory, load, warning);
	if (load !== "light") warning("spycraft.warnings.encumbered", { load });

	const { kits, kitItems } = bestKits(inventory, byId);
	const housings = gadgetHousings(inventory, byId, extraMechanisms, warning);

	// Vehicles (p283, p295–299): weapons past their mounts, upgrades that can't go in, hidden turrets out of a vehicle.
	for (const entry of vehicleProblems.mounts) warning(`spycraft.warnings.vehicleMounts.${entry.reason}`, entry);
	for (const entry of vehicleProblems.misfits) warning(`spycraft.warnings.vehicleUpgrade.${entry.reason}`, entry);
	for (const name of vehicleProblems.turrets) warning("spycraft.warnings.turretHousing", { name });

	return {
		missionCaliber,
		// What a team pick taken now may reach (p221).
		teamCaliber: teamPickCaliber(missionCaliber),
		picks,
		tooHigh,
		restricted,
		possessions: fitted,
		vehicles,
		commonItems: { allowed: allowance, taken: { creation: stored.commonItems, mission: missionItems }, ammunition: ammoItems },
		reserve: { limit, held, extraItems, extraHeld },
		// Under Long-Term Gear: the street value of the gear kept, against the Net Worth it's held to (p224).
		longTerm: longTerm ? { value: keptValue, netWorth: Math.max(0, longTerm.netWorth), over: keptOver } : null,
		upgrades,
		itemUpgrades,
		// At Caliber V, what the picks a feat or ability would raise give instead (F-225).
		raisedAtV: caliberV ? raisedPickNotes(featPicks?.caliberUp, startingDice) : [],
		// The picks a feat or ability lets be taken a Caliber higher, below Caliber V, and those taken so (raisedPickOpen;
		// F-202).
		raised: {
			allowed: caliberV ? [] : featPicks?.caliberUp ?? [],
			taken: picked.filter((item) => item.mode === "up").map((item) => ({ category: item.category, proficiency: item.proficiency ?? "" }))
		},
		carrying: { weight, load, size, capacity: carryingCapacity(strength, size), encumbrance: ENCUMBRANCE[load] },
		protection,
		kits,
		kitItems,
		housings,
		// Where each vehicle's weapons went (module/rules/vehicle-upgrades.js mountWeapons).
		vehicleMounts: vehicleProblems.placed,
		warnings
	};
}

/* -------------------------------------------- */
/*  Gear fitted to its wearer, on a copied agent  */
/* -------------------------------------------- */

/**
 * The ids a copied actor had before it was copied (M146): the last part of the duplicate's, compendium's or export's
 * source UUID, as its `_stats` keep them. Gear fitted to its wearer names them by id, so a copy's own gear still names
 * the original.
 * @param {{duplicateSource?: string|null, compendiumSource?: string|null, exportSource?: {uuid?: string}|null}|null|undefined} stats
 * @returns {string[]}
 */
export function copiedFromIds(stats) {
	const uuids = [stats?.duplicateSource, stats?.compendiumSource, stats?.exportSource?.uuid];
	return [...new Set(uuids.filter((uuid) => typeof uuid === "string" && uuid).map((uuid) => uuid.split(".").at(-1)).filter(Boolean))];
}

/**
 * The updates that keep a copied agent's fitted gear fitted to them (p286–287, p318; M146): armor made for one wearer,
 * personal tailoring and grips or stocks fitted as they went in name their wearer by id, so those that named the
 * original now name the copy. Gear fitted to someone else stays theirs.
 * @param {{_id: string, system?: {fittedTo?: string}}[]} items The copy's items.
 * @param {string[]} formerIds copiedFromIds'.
 * @param {string} id The copy's id.
 * @returns {{_id: string, "system.fittedTo": string}[]}
 */
export function refittedGear(items, formerIds, id) {
	if (!id || !formerIds?.length) return [];
	return (items ?? []).filter((item) => item.system?.fittedTo && item.system.fittedTo !== id && formerIds.includes(item.system.fittedTo))
		.map((item) => ({ _id: item._id, "system.fittedTo": id }));
}
