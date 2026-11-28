import { missionKitAction } from "../actions/archetypes.js";
import { t } from "../i18n.js";
import { gearPicksContext } from "../sheets/gear-picks-context.js";
import { SYSTEM_ID, templatePath } from "../system-id.js";
import { adoptOnRender } from "./window-owner.js";

const { DocumentSheetV2, HandlebarsApplicationMixin } = foundry.applications.api;

/**
 * An agent's mission picks by category (p220–221) in a window of their own:
 * the class picks and Charisma against the picks spent and held in Reserve,
 * the team pick and the picks traded for upgrades (p214). The Classic sheet
 * opens it from its Mission Gear box, which holds only the gear itself as the
 * record sheet's does (p502); the Modern sheet's Gear tab draws the same panel.
 * As a document sheet it saves each change and redraws with the agent.
 */
export class GearPicksApp extends HandlebarsApplicationMixin(DocumentSheetV2) {
	static DEFAULT_OPTIONS = {
		// The Classic agent sheet's classes, so the panel looks as it does on its Back.
		classes: [SYSTEM_ID, "spycraft", "spycraft-agent", "spycraft-classic", "spycraft-agent-classic", "spycraft-gear-picks-window"],
		position: { width: 600, height: "auto" },
		window: { icon: "fa-solid fa-list-check", resizable: true },
		sheetConfig: false,
		ownershipConfig: false,
		form: { submitOnChange: true },
		actions: { missionKit: missionKitAction }
	};

	static PARTS = {
		main: { template: templatePath("apps/gear-picks.hbs") }
	};

	/**
	 * Open an agent's picks, or bring them forward.
	 * @param {Actor} actor An agent.
	 * @returns {GearPicksApp|null} Null for anything but an agent.
	 */
	static openFor(actor) {
		if (actor?.type !== "agent") return null;
		const open = this.windowFor(actor);
		if (open) {
			open.bringToFront();
			return open;
		}
		const app = adoptOnRender(new this({ document: actor }));
		app.render({ force: true });
		return app;
	}

	/**
	 * @param {Actor} actor
	 * @returns {GearPicksApp|undefined} The agent's open picks window.
	 */
	static windowFor(actor) {
		return Object.values(actor.apps).find((app) => app instanceof this);
	}

	/**
	 * The window to reopen after a reload (module/sheets/restore-open-sheets.js),
	 * or null when its agent is gone or this user can no longer see it.
	 * @param {string} uuid The agent's, as the window was saved under.
	 * @returns {GearPicksApp|null}
	 */
	static reopen(uuid) {
		const actor = fromUuidSync(uuid);
		if (actor?.type !== "agent" || !actor.testUserPermission(game.user, "LIMITED")) return null;
		return this.windowFor(actor) ?? new this({ document: actor });
	}

	/** @type {Actor} */
	get actor() {
		return this.document;
	}

	/** @override */
	get title() {
		return t("spycraft.loadout.picksTitle", { name: this.actor.name });
	}

	/** @override */
	async _prepareContext(options) {
		const context = await super._prepareContext(options);
		return Object.assign(context, {
			system: this.actor.system,
			gear: gearPicksContext(this.actor)
		});
	}
}
