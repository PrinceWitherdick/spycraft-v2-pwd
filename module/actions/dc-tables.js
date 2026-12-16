import { registerCardNotes } from "../chat/check-card.js";
import { checkTitle, money, signed, t, warn } from "../i18n.js";
import { caliberNumeral } from "../rules/wealth.js";
import { DC_TABLES, costCutOf, quickEnough, readTable, tableDc, tablesFor } from "../rules/dc-tables.js";
import { chanceOfSuccess } from "../rules/core-tables.js";
import { swimLoad } from "../rules/field-gear.js";
import { registerCheckDialogPart, registerCheckSituation } from "./check.js";
import { hasCash } from "./cash.js";
import { pickTableRows, pickerGroups } from "./table-picker.js";

/**
 * The DC tables of Chapter 2 in play (module/rules/dc-tables.js): a part of
 * the roll dialog (registerCheckDialogPart) adds a "From the table" button
 * that opens the check's table and fills in the DC its picks give, a
 * situation of the check (registerCheckSituation) reads the picks into its
 * DC, error range and modifier, and the card lists the picks with the time,
 * cost and notes they bring.
 */

/**
 * A table's label.
 * @param {string} name A key of DC_TABLES.
 * @param {...string} path
 * @returns {string}
 */
const label = (name, ...path) => t(`spycraft.dcTables.${name}.${path.join(".")}`);

/**
 * A row's label: the largest quarry's Size reads Table 5.13's names.
 * @param {string} name
 * @param {string} group
 * @param {string} row
 * @returns {string}
 */
const rowLabel = (name, group, row) => (group === "size" ? t(`spycraft.sizes.${row}`) : label(name, "groups", group, "rows", row));

/**
 * A table's groups for the picker.
 * @param {string} name
 * @returns {import("./table-picker.js").PickerGroup[]}
 */
export function tableGroups(name) {
	return pickerGroups(DC_TABLES[name].groups, (group, row) => (row === undefined ? label(name, "groups", group, "label") : rowLabel(name, group, row)));
}

/**
 * The table a check reads, if any.
 * @param {string} skill
 * @param {string|null} check
 * @returns {string|null}
 */
export const tableFor = (skill, check) => tablesFor(skill, check)[0] ?? null;

/**
 * A line summing a reading up: the DC (or the modifiers to the DC typed), the error range and the check modifier.
 * @param {import("../rules/dc-tables.js").TableReading} reading
 * @returns {string}
 */
export function readingLine(reading) {
	if (reading.impossible) return t("spycraft.tables.impossible");
	if (reading.useCheck) return t("spycraft.tables.useCheck");
	const parts = [];
	if (reading.dc !== null) parts.push(t("spycraft.tables.dc", { dc: reading.dc }));
	else if (reading.opposed) parts.push(t("spycraft.tables.opposed"));
	else if (reading.dcMod) parts.push(t("spycraft.tables.dcMod", { change: signed(reading.dcMod) }));
	if (reading.error) parts.push(t("spycraft.tables.error", { error: signed(reading.error) }));
	if (reading.modifier) parts.push(t("spycraft.tables.modifier", { modifier: signed(reading.modifier) }));
	if (reading.observer.modifier || reading.observer.error) {
		parts.push(t("spycraft.tables.observer", { modifier: signed(reading.observer.modifier), error: signed(reading.observer.error) }));
	}
	if (reading.missing.length) parts.push(t("spycraft.tables.missing", { groups: reading.missing.map((group) => label(reading.name, "groups", group, "label")).join(", ") }));
	return parts.join(" · ") || t("spycraft.tables.nothing");
}

/**
 * Read a table's picks, with the table's name kept for its labels.
 * @param {string} name
 * @param {import("./table-picker.js").Pick[]} picks
 * @param {import("../rules/dc-tables.js").RowChange[]} [changes] The roller's feats' changes to the rows (`tableRows`).
 * @param {import("../rules/dc-tables.js").CostCut|null} [costCut] The roller's cut to the money (Friends in Low Places).
 * @returns {import("../rules/dc-tables.js").TableReading & {name: string}}
 */
export const readPicks = (name, picks, changes, costCut = null) => ({ ...readTable(DC_TABLES[name], picks, { changes, costCut }), name });

/**
 * Ask which of a table's rows apply.
 * @param {string} name
 * @param {object} [options]
 * @param {import("./table-picker.js").Pick[]} [options.picked]
 * @param {(reading: object) => number|null} [options.odds] The roller's chance against a reading's DC (Table 7.1).
 * @param {import("../rules/dc-tables.js").RowChange[]} [options.changes] The roller's feats' changes to the rows, which
 *   the summary and odds read; the reading returned is the table's own, since the DC it fills in is moved at the roll.
 * @param {string} [options.hint] In place of the table's usual hint.
 * @param {string} [options.ok] The OK button's label.
 * @returns {Promise<(import("../rules/dc-tables.js").TableReading & {name: string})|null>}
 */
export async function pickFromTable(name, { picked = [], odds: oddsOf, changes = [], hint, ok } = {}) {
	const result = await pickTableRows({
		title: label(name, "title"),
		groups: tableGroups(name),
		picked,
		ok,
		hint: hint ?? (DC_TABLES[name].opposed ? t("spycraft.tables.opposedHint") : t("spycraft.tables.hint")),
		summary: (picks) => {
			const reading = readPicks(name, picks, changes);
			const line = readingLine(reading);
			const odds = reading.dc !== null && oddsOf ? oddsOf(reading) : null;
			return odds === null || odds === undefined ? line : `${line} · ${t("spycraft.tables.chance", { chance: odds })}`;
		}
	});
	return result ? readPicks(name, result.picks) : null;
}

/**
 * The DC a check takes from its table's picks: the DC typed, which the dialog fills in with the table's as the roller's
 * feats read its rows (Get Radical!, Lane Dancer, p194), or the table's own with none typed; or, for a table that sets
 * none, the typed DC with the table's modifiers. What the DC field shows is the DC the card holds (F-086).
 * @param {object} reading Read with the roller's feats' changes to the rows.
 * @param {number|null} typed
 * @returns {number|null}
 */
export function checkDcFrom(reading, typed) {
	if (!reading) return typed;
	if (reading.dc !== null) return typed ?? reading.dc;
	return tableDc(reading, typed);
}

/**
 * The table and picks a roll dialog holds.
 * @param {unknown} value The dialog's `dcTable` field: JSON of {name, picks}.
 * @returns {{name: string, picks: object[]}|null}
 */
export function storedTable(value) {
	try {
		const saved = JSON.parse(String(value || "null"));
		return saved?.name ? { name: saved.name, picks: Array.isArray(saved.picks) ? saved.picks : [] } : null;
	} catch {
		return null;
	}
}

/**
 * Warn, and call the roll off.
 * @param {string} key
 * @param {object} [data]
 * @returns {false}
 */
function refuse(key, data) {
	warn(key, data);
	return false;
}

/** The tables whose money the check spends, so the roller must have it on hand (p138; M140). */
const PAID_TABLES = Object.freeze(["canvassArea"]);

/**
 * The situation a table's picks make for a check (registerCheckSituation): an impossible check isn't made, nor one
 * another check replaces, nor one with a required group unpicked or a row that needs the kit not used (Tables 2.19,
 * 2.29, 2.30); otherwise the table sets the DC, or adds to the one typed, and gives its error range and modifier. The
 * GC's request sets its own.
 * @param {string} name
 * @returns {(actor: Actor, context: import("./check.js").SituationContext) => Promise<object|null|false>}
 */
function tableSituation(name) {
	return async (actor, { skill, check, form, request, gear, ruleEffects }) => {
		const saved = request ? null : storedTable(form.dcTable);
		// Only picks from the chosen check's own table count.
		if (saved?.name !== name || tableFor(skill, check) !== name) return null;
		// The roller's feats may read some rows otherwise (Get Radical!, Lane Dancer, p194).
		const reading = readPicks(name, saved.picks, ruleEffects?.tableRows);
		// The roller's rules may cut the money (Friends in Low Places' Canvass Area, p74; M103).
		const costCut = reading.cost !== null ? costCutOf(ruleEffects) : null;
		if (reading.impossible) return refuse("spycraft.tables.impossibleWarn", { check: checkTitle(skill, check) });
		if (reading.useCheck) {
			const [useSkill, useCheck] = reading.useCheck.split(".");
			return refuse("spycraft.tables.useCheckWarn", { check: checkTitle(useSkill, useCheck) });
		}
		if (reading.missing.length) return refuse("spycraft.tables.missingWarn");
		// Quick Change makes free only a check that would take 2d4 minutes or less (p36; F-264).
		if (ruleEffects?.checkTimeFree && !quickEnough(reading)) return refuse("spycraft.tables.tooLongForFree");
		if (reading.kit && gear?.name && !(gear.gear > 0)) return refuse("spycraft.tables.needsKit", { gear: gear.name });
		// A table whose money must be on hand to make the check: a Canvass Area's, which the GC's Apply pays (p138; M140).
		if (PAID_TABLES.includes(name) && reading.cost && !hasCash(actor, readPicks(name, saved.picks, ruleEffects?.tableRows, costCut).cost)) return false;
		return {
			adjustDc: (typed) => checkDcFrom(reading, typed),
			modifier: reading.modifier,
			error: reading.error,
			// The feats' changes go with the picks, so the card reads the table as the roll did.
			state: { dcTable: {
				name, picks: reading.picks, ...(ruleEffects?.tableRows?.length ? { changes: ruleEffects.tableRows } : {}), ...(costCut ? { costCut } : {})
			} }
		};
	};
}

/**
 * The rows a table starts with for a roller, before anything is picked, by table name.
 * @type {Record<string, (actor: Actor) => {group: string, row: string}[]>}
 */
const DEFAULT_PICKS = {
	// Table 2.24's load is the swimmer's own, a flotation vest's 50 lbs. lighter (p118, p286).
	swim: (actor) => {
		const load = swimLoad(actor.system.loadout?.carrying ?? null, actor.system.featEffects?.swimLighter ?? 0);
		return load ? [{ group: "encumbrance", row: load }] : [];
	}
};

/**
 * @param {string} name
 * @param {Actor|null} actor
 * @returns {{group: string, row: string}[]} DEFAULT_PICKS' rows for the table and roller.
 */
const defaultPicks = (name, actor) => (actor && DEFAULT_PICKS[name]?.(actor)) || [];

/**
 * The roll dialog's table button (registerCheckDialogPart): it opens the chosen check's table, with Table 7.1's odds
 * against each reading (p399), keeps the picks and fills in the DC they give; a new check clears them. It's hidden
 * for a check without a table.
 * @type {import("./check.js").CheckDialogPart}
 */
const TABLE_BUTTON = {
	applies: ({ skill, checks, request }) => !request && checks.some((row) => tableFor(skill, row.key)),
	template: "dialogs/dc-table-button.hbs",
	hint: "spycraft-check-dialog__table",
	render(root, { actor, skill, field, chosen, bonus, refresh, effects }) {
		const button = root.querySelector("[data-dc-table]");
		const line = root.querySelector(".spycraft-check-dialog__table");
		const stored = () => storedTable(field("dcTable")?.value);
		// The roller's feats may read some rows otherwise (Get Radical!, Ghost Mastery, p194, p197).
		const changes = () => effects().tableRows ?? [];
		// The DC the dialog opened with, and the one the table last filled in, which a new check takes back.
		const openingDc = field("dc")?.value ?? "";
		let filledDc = null;
		root.addEventListener("change", (change) => {
			if (change.target.name !== "check" || !field("dcTable")) return;
			field("dcTable").value = "";
			if (filledDc !== null && field("dc")?.value === filledDc) field("dc").value = openingDc;
			filledDc = null;
			if (line) line.textContent = "";
		});
		button?.addEventListener("click", async (click) => {
			click.preventDefault();
			const name = tableFor(skill, chosen().check);
			if (!name) return;
			const saved = stored();
			const reading = await pickFromTable(name, {
				picked: saved?.name === name ? saved.picks : defaultPicks(name, actor),
				changes: changes(),
				odds: (picked) => {
					const total = bonus(picked.modifier ?? 0);
					return total === null ? null : chanceOfSuccess(picked.dc, total);
				}
			});
			if (!reading) return;
			field("dcTable").value = JSON.stringify({ name, picks: reading.picks });
			// The DC as the roller's feats read the rows, as the picker showed it and the card holds it (F-086).
			const read = readPicks(name, reading.picks, changes());
			if (read.dc !== null && field("dc")) {
				field("dc").value = read.dc;
				filledDc = field("dc").value;
			}
			if (line) line.textContent = readingLine(read);
			refresh();
		});
		return {
			refresh: () => {
				if (button) button.hidden = !tableFor(skill, chosen().check);
			},
			label: "dcTable",
			// The odds read the DC typed, so what the roll does to it (a table that only modifies one) counts here as a
			// modifier the other way.
			modifier: () => {
				const saved = stored();
				if (!saved) return 0;
				const reading = readPicks(saved.name, saved.picks, changes());
				const value = field("dc")?.value;
				const typed = value === "" || value == null ? null : Number(value);
				const dc = typed === null ? null : checkDcFrom(reading, typed);
				return reading.modifier - (dc === null ? 0 : dc - typed);
			}
		};
	}
};

/**
 * The card's lines for a check made from a table.
 * @param {object} state
 * @returns {string[]}
 */
function tableNotes(state) {
	const used = state.dcTable;
	if (!used || !DC_TABLES[used.name]) return [];
	const reading = readPicks(used.name, used.picks ?? [], used.changes ?? [], used.costCut ?? null);
	const picks = reading.picks.map((pick) => `${rowLabel(used.name, pick.group, pick.row)}${pick.count ? ` ×${pick.count}` : ""}`);
	const lines = [t("spycraft.tables.cardLine", { table: label(used.name, "title"), picks: picks.join("; ") || t("spycraft.tables.nothing") })];
	if (reading.observer.modifier || reading.observer.error) {
		lines.push(t("spycraft.tables.observerLine", { modifier: signed(reading.observer.modifier), error: signed(reading.observer.error) }));
	}
	if (reading.times.length) {
		const time = reading.times.map((row) => label(used.name, "times", row)).join(" ");
		lines.push(reading.timeFactor !== 1
			? t("spycraft.tables.timeTimes", { time, factor: reading.timeFactor })
			: t("spycraft.tables.time", { time }));
	}
	if (reading.cost !== null && reading.cost !== reading.fullCost) {
		lines.push(t("spycraft.checkTimes.costCut", { cost: money(reading.cost), full: money(reading.fullCost) }));
	} else if (reading.cost !== null) lines.push(t("spycraft.tables.cost", { cost: money(reading.cost) }));
	if (reading.caliber !== null) lines.push(t("spycraft.tables.caliber", { caliber: caliberNumeral(reading.caliber) }));
	if (reading.kit) lines.push(t("spycraft.tables.kit"));
	lines.push(...reading.notes.map((row) => label(used.name, "notes", row)));
	return lines;
}

/** Called during init. */
export function registerDcTables() {
	registerCardNotes(tableNotes);
	registerCheckDialogPart(TABLE_BUTTON);
	// Before the check's other situations, so a refused table asks nothing more, and its DC comes first.
	for (const [name, table] of Object.entries(DC_TABLES)) {
		for (const key of table.checks) registerCheckSituation(key, tableSituation(name), { everyRoll: true, order: -1 });
	}
}
