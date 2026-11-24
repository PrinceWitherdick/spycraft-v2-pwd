import { briefingHtml, briefingStyleLabel, briefingStyleOptions, openTransmitDialog, previewBriefing } from "../actions/briefing.js";
import { t } from "../i18n.js";
import { BRIEFING_SPEEDS, CLASSIFICATIONS, STAMPS } from "../rules/briefing.js";
import { templatePath } from "../system-id.js";

const { JournalEntryPageProseMirrorSheet } = foundry.applications.sheets.journal;

/**
 * A briefing journal page (module/data-models/briefing.js): in edit mode the journal's own editor for its words, with
 * the briefing's style, classification, stamps, memo lines and speed above it; in view mode its words as the Journal
 * shows any text page, under a line naming its style, with the GC's Preview and Transmit buttons. Its owner sees
 * what's redacted (@Redact[...]) marked, and everyone else the bars.
 */
export class BriefingPageSheet extends JournalEntryPageProseMirrorSheet {
	static DEFAULT_OPTIONS = {
		classes: ["spycraft", "spycraft-briefing-page"],
		window: { icon: "fa-solid fa-satellite-dish" }
	};

	static EDIT_PARTS = {
		header: super.EDIT_PARTS.header,
		briefing: { template: templatePath("journal/briefing-settings.hbs") },
		content: super.EDIT_PARTS.content,
		footer: super.EDIT_PARTS.footer
	};

	static VIEW_PARTS = {
		content: { template: templatePath("journal/briefing-view.hbs"), root: true }
	};

	/** @override */
	async _preparePartContext(partId, context, options) {
		context = await super._preparePartContext(partId, context, options);
		if (partId === "briefing") Object.assign(context, this.#settingsContext());
		if (partId === "content" && this.isView) {
			const system = this.page.system;
			context.text.enriched = await briefingHtml(this.page, { forPlayers: !this.page.isOwner });
			context.briefing = {
				styleLine: t("spycraft.briefing.styleLine", { style: briefingStyleLabel(system.style) }),
				gc: game.user.isGM
			};
		}
		return context;
	}

	/** The briefing's own fields, for the settings part. */
	#settingsContext() {
		const system = this.page.system;
		const options = (keys, prefix) => keys.map((key) => ({ value: key, label: t(`spycraft.briefing.${prefix}.${key}`) }));
		return {
			briefing: {
				system,
				styles: briefingStyleOptions(),
				classifications: options(CLASSIFICATIONS, "classifications"),
				stamps: STAMPS.map((key) => ({ key, label: t(`spycraft.briefing.stamps.${key}`), checked: system.stamps.has(key) })),
				speeds: BRIEFING_SPEEDS,
				gc: game.user.isGM
			}
		};
	}

	/** @override */
	_prepareSubmitData(event, form, formData, updateData) {
		// The stamps are ticks, one per stamp: a set of the ones ticked.
		const ticked = STAMPS.filter((key) => formData.object[`stamps.${key}`]);
		for (const key of STAMPS) delete formData.object[`stamps.${key}`];
		if (form.querySelector("[data-briefing-stamps]")) formData.object["system.stamps"] = ticked;
		return super._prepareSubmitData(event, form, formData, updateData);
	}

	/**
	 * The Preview and Transmit buttons, bound to the buttons themselves rather than as the sheet's actions: a page drawn
	 * inside the journal's own sheet isn't framed, and the journal's sheet would see its clicks too.
	 * @override
	 */
	async _onRender(context, options) {
		await super._onRender(context, options);
		for (const button of this.element.querySelectorAll("[data-briefing-button]")) {
			if (button.dataset.bound) continue;
			button.dataset.bound = "true";
			button.addEventListener("click", (event) => {
				event.preventDefault();
				event.stopPropagation();
				if (button.dataset.briefingButton === "preview") previewBriefing(this.page);
				else openTransmitDialog(this.page);
			});
		}
	}
}
