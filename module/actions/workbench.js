import { postNote } from "../chat/cards.js";
import { t } from "../i18n.js";
import { assemblyCatalog } from "../apps/pack-entries.js";
import { LIMITED_SOURCES } from "../rules/gear.js";
import { caliberNumeral } from "../rules/wealth.js";
import {
	ASSEMBLED_ERROR, FIELD_TEST_FLAG, assemblyCaliberMax, assemblyCost, assemblyMinutes, assemblyRefusal, assemblyTableCount, fieldTestOptions,
	stripParts
} from "../rules/workbench.js";
import { registerGearPlay } from "../sheets/gear-play.js";
import { SYSTEM_ID } from "../system-id.js";
import { askFields, chooseOption, confirm } from "./check.js";
import { refuse } from "./check-results.js";
import { epochs, registerActionPart } from "./feat-rules.js";
import { controls, refundReserveItems, reserveItemCount, spendReserveItems } from "./gear.js";
import { ownedCopy } from "./pick-items.js";
import { advanceClockFor } from "./class-dice.js";
import { TIME_UNITS } from "../rules/time.js";

/**
 * M93: the workbench, the Foundry side (module/rules/workbench.js).
 * - Field Test (Inventor, p77), an action rule's `fieldTest` with the class level as its value: in the Intel Phase,
 *   once a mission, the player picks 1 requested pick (from Level 7, 2 at −1 or 1 at −2), each marked with the
 *   `fieldTest` flag ({mission, cut}). The gear data model takes the cut off the item's error range (`addedError`),
 *   which every attack with it, every check with it as a kit and every skill check made with it (the check dialog's
 *   Made with, module/actions/check-item.js) reads.
 * - Assembly (Inventor, p77), an action rule's `assemble` with the class level as its value: once a session, the
 *   player picks one of their gear tables (claiming a new one while the class level allows more, kept in the actor's
 *   `assemblyTables` flag) and a pick on it, of Medium or smaller Size and Caliber ½ the class level at most. It spends
 *   as many Reserve Common Items as its Caliber, and the item comes as `assembly` gear, lost at the mission's end, with
 *   2 more error range. Its card says how long it took: the Request DC in minutes, halved with Edison (p78). The gear
 *   sheet's Strip for parts gives back ½ its Caliber in Reserve Common Items.
 * - Smartgun (p78) reads the weapon's `assembled`, `underTest`, `size` and `proficiency` from the attack's weapon context
 *   (module/rules/feat-rules.js weaponDescriptor), with a condition's `any`, `maxSize` and `not`.
 */

/** The actor flag naming the gear tables an Inventor's Assembly has claimed. */
export const TABLES_FLAG = "assemblyTables";

/* -------------------------------------------- */
/*  Field Test                                   */
/* -------------------------------------------- */

/**
 * The picks the Inventor may put under test (p77): mission gear requested in the Intel Phase, not under test already.
 * @param {Actor} actor
 * @returns {Item[]}
 */
const testable = (actor) => actor.items.filter((item) => LIMITED_SOURCES.includes(item.system.pick?.source) && !(item.system.underTest > 0)
	&& item.system.addedError !== undefined);

/**
 * Ask which picks go under test, and how (p77). Spends nothing.
 * @param {Actor} actor
 * @param {object} rule
 * @returns {Promise<{items: Item[], cut: number}|false>}
 */
async function prepareFieldTest(actor, rule) {
	if (!controls(actor)) return false;
	const items = testable(actor);
	if (!items.length) return refuse("spycraft.workbench.nothingToTest", { name: actor.name });
	const ways = fieldTestOptions(Number(rule.value) || 0);
	const pickOptions = items.map((item) => ({ value: item.id, label: `${item.name} (${caliberNumeral(item.system.caliber)})` }));
	const wide = ways.some((way) => way.picks > 1) && items.length > 1;
	const form = await askFields({
		title: t("spycraft.workbench.testTitle", { name: actor.name }),
		icon: "fa-solid fa-flask",
		hint: t("spycraft.workbench.testHint"),
		fields: [
			...(ways.length > 1 ? [{
				name: "way", label: t("spycraft.workbench.way"), value: ways[0].key,
				options: ways.map((way) => ({ value: way.key, label: t(`spycraft.workbench.ways.${way.key}`) }))
			}] : []),
			{ name: "first", label: t("spycraft.workbench.firstPick"), options: pickOptions, value: pickOptions[0].value },
			...(wide ? [{ name: "second", label: t("spycraft.workbench.secondPick"), options: pickOptions, value: pickOptions[1].value }] : [])
		],
		ok: t("spycraft.workbench.test")
	});
	if (!form) return false;
	const way = ways.find((entry) => entry.key === form.way) ?? ways[0];
	const ids = [...new Set([form.first, way.picks > 1 ? form.second : null].filter(Boolean))].slice(0, way.picks);
	const picked = items.filter((item) => ids.includes(item.id));
	if (!picked.length) return false;
	return { items: picked, cut: way.cut };
}

/**
 * Mark the picks under test for the mission (p77).
 * @param {Actor} actor
 * @param {object} _rule
 * @param {{items: Item[], cut: number}} state
 */
async function runFieldTest(actor, _rule, { items, cut }) {
	const mission = epochs().mission;
	await actor.updateEmbeddedDocuments("Item", items.map((item) => ({ _id: item.id, [`flags.${SYSTEM_ID}.${FIELD_TEST_FLAG}`]: { mission, cut } })));
	return postNote(actor, t("spycraft.workbench.tested", { name: actor.name, items: items.map((item) => item.name).join(", "), cut }));
}

/* -------------------------------------------- */
/*  Assembly                                     */
/* -------------------------------------------- */

/** @param {Actor} actor @returns {string[]} The gear tables the actor's Assembly has claimed. */
const claimedTables = (actor) => [actor.getFlag(SYSTEM_ID, TABLES_FLAG) ?? []].flat();

/**
 * Ask which table and which pick to build (p77). Spends nothing.
 * @param {Actor} actor
 * @param {object} rule
 * @returns {Promise<{entry: object, table: string, claim: boolean, half: boolean}|false>}
 */
async function prepareAssembly(actor, rule) {
	if (!controls(actor)) return false;
	const level = Number(rule.value) || 0;
	const allowed = assemblyTableCount(level);
	if (!allowed) return refuse("spycraft.workbench.noTables", { name: actor.name });
	const catalog = await assemblyCatalog();
	const tables = [...new Set(catalog.map((entry) => entry.table))];
	const claimed = claimedTables(actor).filter((table) => tables.includes(table)).slice(0, allowed);
	const open = claimed.length < allowed ? tables.filter((table) => !claimed.includes(table)) : [];
	const table = await chooseOption({
		title: t("spycraft.workbench.assemblyTitle", { name: actor.name }),
		label: t("spycraft.workbench.table", { claimed: claimed.length, allowed }),
		hint: t("spycraft.workbench.assemblyHint", { caliber: caliberNumeral(assemblyCaliberMax(level)), items: reserveItemCount(actor) }),
		options: [
			...claimed.map((value) => ({ value, label: value })),
			...open.map((value) => ({ value, label: t("spycraft.workbench.newTable", { table: value }) }))
		],
		ok: t("spycraft.workbench.next")
	});
	if (!table) return false;
	const builder = { classLevel: level, items: reserveItemCount(actor) };
	const entries = catalog.filter((entry) => entry.table === table && !assemblyRefusal(entry, builder));
	if (!entries.length) return refuse("spycraft.workbench.nothingToBuild", { table, caliber: caliberNumeral(assemblyCaliberMax(level)), items: builder.items });
	const half = Boolean(actor.system.featEffects?.assemblyHalfTime);
	const uuid = await chooseOption({
		title: t("spycraft.workbench.assemblyTitle", { name: actor.name }),
		label: t("spycraft.workbench.pick", { table }),
		options: entries.map((entry) => ({
			value: entry.uuid,
			label: t("spycraft.workbench.pickOption", { name: entry.name, caliber: caliberNumeral(entry.caliber), minutes: assemblyMinutes(entry.caliber, { half }) })
		})),
		ok: t("spycraft.workbench.build")
	});
	const entry = entries.find((each) => each.uuid === uuid);
	return entry ? { entry, table, claim: !claimed.includes(table), half } : false;
}

/**
 * Spend the Reserve Common Items, the agent's own first (p77).
 * @param {Actor} actor
 * @param {object} _rule
 * @param {object} state prepareAssembly's.
 * @returns {Promise<boolean>}
 */
async function payAssembly(actor, _rule, state) {
	const cost = assemblyCost(state.entry.caliber);
	if (reserveItemCount(actor) < cost) return refuse("spycraft.workbench.tooFewItems", { name: actor.name, count: cost });
	const { paid, update } = spendReserveItems(actor, cost);
	state.paid = paid;
	await actor.update(update);
	return true;
}

/**
 * Give the Reserve Common Items back, as when a later payment fails.
 * @param {Actor} actor
 * @param {object} _rule
 * @param {object} state
 */
async function refundAssembly(actor, _rule, state) {
	if (state.paid) await actor.update(refundReserveItems(actor, state.paid));
}

/**
 * Build the pick: it comes as assembled gear, and the table is the Inventor's from now on (p77).
 * @param {Actor} actor
 * @param {object} _rule
 * @param {object} state
 */
async function runAssembly(actor, _rule, state) {
	const { entry, table, claim, half } = state;
	const minutes = assemblyMinutes(entry.caliber, { half });
	const document = await fromUuid(entry.uuid);
	if (!document) return refundAssembly(actor, _rule, state);
	const [item] = await actor.createEmbeddedDocuments("Item", [ownedCopy(document, { source: "assembly" })]);
	if (claim) await actor.setFlag(SYSTEM_ID, TABLES_FLAG, [...claimedTables(actor), table]);
	const lines = [t("spycraft.workbench.built", { name: actor.name, item: item?.name ?? entry.name, table, count: assemblyCost(entry.caliber), minutes })];
	if (half) lines.push(t("spycraft.workbench.edison"));
	// The minutes pass on the game clock, but in a fight (p77; M138).
	lines.push(t(await advanceClockFor(actor, minutes * TIME_UNITS.minute) ? "spycraft.workbench.clockMoved" : "spycraft.workbench.clockKept", { minutes }));
	lines.push(t("spycraft.workbench.builtError", { error: ASSEMBLED_ERROR }));
	return postNote(actor, lines.join(" "));
}

/* -------------------------------------------- */
/*  Strip for parts (p78)                        */
/* -------------------------------------------- */

/**
 * The gear sheet's part for an assembled pick: what it adds to the error range, and Strip for parts.
 * @param {Item} item
 * @param {import("../sheets/gear-play.js").GearPlayHelpers} helpers
 */
function workbenchPlay(item, { editable, button }) {
	const lines = [];
	const buttons = [];
	const cut = item.system.underTest ?? 0;
	if (cut) lines.push(t("spycraft.workbench.underTestLine", { cut }));
	if (item.system.assembled) {
		const parts = stripParts(item.system.caliber);
		lines.push(t("spycraft.workbench.assembledLine", { error: ASSEMBLED_ERROR }));
		if (editable) buttons.push(button("stripParts", "spycraft.workbench.strip", "fa-solid fa-screwdriver-wrench", { data: parts }));
	}
	return lines.length || buttons.length ? { lines, buttons } : null;
}

/**
 * Take an assembled pick apart for Reserve Common Items (p78).
 * @param {Item} item
 */
export async function stripForParts(item) {
	const actor = item.parent;
	if (!actor?.isOwner || !item.system.assembled) return;
	const parts = stripParts(item.system.caliber);
	if (!(await confirm(t("spycraft.workbench.stripTitle", { item: item.name }), t("spycraft.workbench.stripAsk", { item: item.name, ...parts })))) return;
	await actor.deleteEmbeddedDocuments("Item", [item.id]);
	await actor.update(refundReserveItems(actor, { items: parts.items, bonusItems: 0 }));
	// Taking it apart takes as many minutes as its Request DC, which Edison doesn't halve (p78; M138).
	const { minutes } = parts;
	const clock = t(await advanceClockFor(actor, minutes * TIME_UNITS.minute) ? "spycraft.workbench.clockMoved" : "spycraft.workbench.clockKept", { minutes });
	await postNote(actor, `${t("spycraft.workbench.stripped", { name: actor.name, item: item.name, ...parts })} ${clock}`);
}

/* -------------------------------------------- */
/*  Registration                                 */
/* -------------------------------------------- */

/** Hook up Field Test's and Assembly's actions and the gear sheet's part. Called during init. */
export function registerWorkbench() {
	registerActionPart({ field: "fieldTest", posts: true, prepare: prepareFieldTest, run: runFieldTest });
	registerActionPart({ field: "assemble", posts: true, prepare: prepareAssembly, pay: payAssembly, refund: refundAssembly, run: runAssembly });
	registerGearPlay("workbench", { order: 6, context: workbenchPlay, actions: { stripParts: stripForParts } });
}
