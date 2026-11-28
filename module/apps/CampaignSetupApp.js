import { t } from "../i18n.js";
import { campaignSetup } from "../actions/campaign-setup.js";
import { ORGANIZATION_PRESETS, cleanSetup, organizationPresetNames } from "../rules/campaign-setup.js";
import { SETTINGS, getSetting, setSetting } from "../settings.js";
import { changeSetting, settingRowFor } from "../sheets/settings-tab.js";
import { SYSTEM_ID, templatePath } from "../system-id.js";
import { CampaignQualitiesApp } from "./CampaignQualitiesApp.js";
import { SingletonApp } from "./SingletonApp.js";

/**
 * The GC's campaign setup: the agents' Organization (with ready-made names to pick), the campaign's name, the starting
 * level and the initiative rules, with the campaign qualities a button away. Asked once, when a GC first opens the
 * world (offerCampaignSetup in module/actions/campaign-setup.js), and opened again from the Settings page. Saving,
 * "Not now" and closing it all mark it seen, so it never asks twice. New agents take the two names where theirs are blank
 * (agentSetupUpdate, in SpycraftActor._preCreate and the builder's draft); module/rules/campaign-setup.js says which.
 */
export class CampaignSetupApp extends SingletonApp {
	static DEFAULT_OPTIONS = {
		id: `${SYSTEM_ID}-campaign-setup`,
		classes: ["spycraft", "spycraft-campaign-setup"],
		tag: "form",
		window: { title: "spycraft.campaignSetup.title", icon: "fa-solid fa-flag", resizable: true },
		position: { width: 560, height: "auto" },
		form: { handler: CampaignSetupApp.#onSubmit, closeOnSubmit: true },
		actions: {
			pickPreset: CampaignSetupApp.#onPickPreset,
			openQualities: () => CampaignQualitiesApp.open(),
			notNow: CampaignSetupApp.#onNotNow
		}
	};

	static PARTS = {
		main: { template: templatePath("apps/campaign-setup.hbs") }
	};

	/** @override */
	async _prepareContext(options) {
		const context = await super._prepareContext(options);
		const setup = campaignSetup();
		// The two settings' controls as the Settings page draws them (module/sheets/settings-tab.js), their bounds and
		// choices read off their registrations.
		const initiative = settingRowFor(SETTINGS.initiativeMode);
		return Object.assign(context, {
			organization: setup.organization,
			campaign: setup.campaign,
			presets: ORGANIZATION_PRESETS.map((group) => ({ caption: t(`spycraft.campaignSetup.presets.${group.group}`), names: group.names })),
			presetNames: organizationPresetNames(),
			level: settingRowFor(SETTINGS.startingLevel),
			initiative: (initiative?.choices ?? []).map((choice) => ({ ...choice, label: t(choice.label) }))
		});
	}

	/** @override */
	async _onRender(context, options) {
		await super._onRender(context, options);
		this.element.querySelector("input[name=organization]")?.addEventListener("input", () => this.#markPreset());
	}

	/** Press the ready-made name that's in the Organization field, and only that one. */
	#markPreset() {
		const name = this.element.querySelector("input[name=organization]")?.value.trim() ?? "";
		for (const chip of this.element.querySelectorAll("[data-action=pickPreset]")) chip.setAttribute("aria-pressed", String(chip.dataset.name === name));
	}

	/** Fill the Organization field from a ready-made name. */
	static #onPickPreset(_event, target) {
		const field = this.element.querySelector("input[name=organization]");
		if (!field) return;
		field.value = target.dataset.name;
		this.#markPreset();
		field.focus();
	}

	/** Close without saving, and don't ask again: the Settings page opens it when wanted. */
	static async #onNotNow() {
		await setSetting(SETTINGS.campaignSetup, { ...campaignSetup(), done: true });
		await this.close();
	}

	/**
	 * Closed any other way (the title bar's X, Escape), it's seen too, as "Not now" has it, so it isn't asked again at
	 * the next load. Save and "Not now" have already marked it.
	 * @override
	 */
	async _onClose(options) {
		await super._onClose(options);
		if (game.user.isGM && !campaignSetup().done) await setSetting(SETTINGS.campaignSetup, { ...campaignSetup(), done: true });
	}

	/** Save the names, the level and the initiative rules, and mark the setup seen. */
	static async #onSubmit(_event, _form, formData) {
		const data = formData.object;
		await setSetting(SETTINGS.campaignSetup, cleanSetup({ organization: data.organization, campaign: data.campaign, done: true }));
		// Written as the Settings page writes them: the level rounded and held to its bounds, and only a choice the
		// initiative setting has.
		await changeSetting(SETTINGS.startingLevel, data.startingLevel);
		if (data.initiativeMode && data.initiativeMode !== getSetting(SETTINGS.initiativeMode)) await changeSetting(SETTINGS.initiativeMode, data.initiativeMode);
	}
}
