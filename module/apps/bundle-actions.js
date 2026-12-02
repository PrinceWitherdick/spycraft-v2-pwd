import { addBundleEntry } from "../actions/intel-phase.js";

/** The bundle's two Add buttons, in the Intel Phase window and the mission ledger, for a window's `actions`. */
export const BUNDLE_ADD_ACTIONS = Object.freeze({
	/** Add a bundle pick with no item chosen yet, at the Caliber picked beside the button. @this {ApplicationV2} */
	addBundlePick() {
		const caliber = Number(this.element.querySelector("[data-new-bundle-caliber]")?.value) || 1;
		return addBundleEntry("pick", { caliber });
	},
	/** Add a Common Item to the bundle, by the name typed beside the button. @this {ApplicationV2} */
	addBundleCommon() {
		const input = this.element.querySelector("[data-new-bundle-common]");
		return addBundleEntry("common", { name: String(input?.value ?? "").trim() });
	}
});
