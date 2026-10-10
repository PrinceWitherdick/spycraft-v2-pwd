import { FOCUSED_STATUSES, addStatuses, askStatusFocus } from "../actions/conditions.js";
import { GM_TOOLKIT_TYPE, offersGmToolkit } from "../actions/gm-toolkit.js";
import { SYSTEM_PATH } from "../system-id.js";

/** A new agent's portrait and token until the player picks their own: a figure in a hat, dark glasses and a raincoat. */
export const AGENT_IMAGE = `${SYSTEM_PATH}/assets/icons/actors/agent.svg`;

/**
 * The system's actors. Agents start with the spy rather than the mystery man:
 * core asks for the default artwork when an actor is made without a picture,
 * for its prototype token, and for the file picker's reset. Create Actor
 * offers the GC Toolkit only as offersGmToolkit says. And switching on hidden
 * or fixated from the token HUD asks whom it's about.
 */
export class SpycraftActor extends foundry.documents.Actor {
	/** @override */
	async toggleStatusEffect(statusId, options = {}) {
		const on = options.active ?? !this.statuses.has(statusId);
		if (!on || !FOCUSED_STATUSES.includes(statusId) || this.statuses.has(statusId)) return super.toggleStatusEffect(statusId, options);
		const flags = await askStatusFocus(this, statusId);
		if (flags === undefined) return false;
		const [added] = await addStatuses(this, [statusId], flags ? { flags } : {});
		return Boolean(added);
	}

	/** @override */
	static async createDialog(data = {}, createOptions = {}, { types, ...options } = {}) {
		if (!offersGmToolkit()) types = (types ?? this.TYPES).filter((type) => type !== GM_TOOLKIT_TYPE);
		return super.createDialog(data, createOptions, { types, ...options });
	}

	/** @override */
	static getDefaultArtwork(actorData) {
		const artwork = super.getDefaultArtwork(actorData);
		if (actorData?.type !== "agent") return artwork;
		return { ...artwork, img: AGENT_IMAGE, texture: { ...artwork.texture, src: AGENT_IMAGE } };
	}
}

/** Called during init. */
export function registerActor() {
	CONFIG.Actor.documentClass = SpycraftActor;
}
