import { warn } from "../i18n.js";
import { registerActionPart } from "./feat-rules.js";

/**
 * Jinx (p192; M126): activating an opponent's error as a critical failure costs 1 action die less, to no less than 0.
 * The check card offers any action rule's `errorDiscount` as its holder activates the error (module/chat/check-card.js
 * offerErrorDiscount), spending the use there; the feat's own button only says so, spending nothing.
 */

/** Called during init. */
export function registerJinx() {
	registerActionPart({
		field: "errorDiscount",
		prepare: (actor) => {
			warn("spycraft.check.jinxFromCard", { name: actor.name });
			return false;
		},
		run: async () => null
	});
}
