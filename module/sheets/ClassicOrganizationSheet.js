import { t } from "../i18n.js";
import { RATINGS } from "../rules/organizations.js";
import { templatePath } from "../system-id.js";
import { blankRows } from "./actor-sheets.js";
import { OrganizationSheet } from "./OrganizationSheet.js";

/** The worksheet's Subsidiaries box has three lines (p496). */
const SUBSIDIARY_LINES = 3;

/**
 * The Classic organization sheet: the book's Organization Record Worksheet
 * (p496) as its first page, Worksheet, with Members and Notes after it. Each
 * box's Rating sits in its banner, which the worksheet leaves out, and the
 * totals sit under the name and concept. The Modern sheet (OrganizationSheet)
 * supplies the context and actions; this one only lays them out.
 */
export class ClassicOrganizationSheet extends OrganizationSheet {
	static DEFAULT_OPTIONS = {
		classes: ["spycraft-organization-classic", "spycraft-classic", "spycraft-worksheet-sheet"],
		position: { width: 760 }
	};

	static PARTS = {
		tabs: { template: templatePath("actor/tab-rail.hbs") },
		worksheet: { template: templatePath("actor/organization/classic/worksheet.hbs"), scrollable: [""] },
		members: { template: templatePath("actor/organization/members.hbs"), scrollable: [""] },
		notes: { template: templatePath("actor/organization/notes.hbs"), scrollable: [""] }
	};

	static TABS = {
		primary: {
			initial: "worksheet",
			labelPrefix: "spycraft.organization.classicTabs",
			tabs: [
				{ id: "worksheet", icon: "fa-solid fa-file" },
				{ id: "members", icon: "fa-solid fa-users" },
				{ id: "notes", icon: "fa-solid fa-book-open" }
			]
		}
	};

	/** @override */
	async _prepareContext(options) {
		const context = await super._prepareContext(options);
		const { ratings } = this.actor.system;
		return Object.assign(context, {
			// The Worksheet's Subsidiaries box holds the parent too, so the Members tab leaves out its Structure panel.
			classic: true,
			goalBlanks: blankRows(ratings.goals, context.goals.length),
			historyBlanks: blankRows(ratings.history, context.turningPoints.length),
			siteBlanks: blankRows(ratings.sites, context.sites.length),
			subsidiaryBlanks: blankRows(SUBSIDIARY_LINES, context.subsidiaries.length),
			// "Goals Rating" and so on, for the banners' boxes.
			ratingNames: Object.fromEntries(RATINGS.map((key) => [
				key, t("spycraft.organization.worksheet.ratingName", { rating: t(`spycraft.organization.ratings.${key}`) })
			]))
		});
	}
}
