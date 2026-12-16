import { FOCUSED_STATUSES, addStatuses, askStatusFocus } from "../actions/conditions.js";
import { takeHudRounds, toggledForRounds } from "../actions/condition-tips.js";
import { agentSetupUpdate } from "../actions/campaign-setup.js";
import { GM_TOOLKIT_TYPE, offersGmToolkit } from "../actions/gm-toolkit.js";
import { namingMechanisms } from "../data-models/gear.js";
import { dialogClasses } from "../dialogs.js";
import { iconsOnBothCores } from "../rules/core-icons.js";
import { SYSTEM_PATH } from "../system-id.js";

/** A new agent's portrait and token until the player picks their own: a figure in a hat, dark glasses and a raincoat. */
export const AGENT_IMAGE = `${SYSTEM_PATH}/assets/icons/actors/agent.svg`;

/** A new NPC's portrait and token until the GC picks one: a face no one can make out. */
export const NPC_IMAGE = `${SYSTEM_PATH}/assets/icons/actors/npc.svg`;

/** The default picture for each actor type that has its own. */
const DEFAULT_IMAGES = Object.freeze({ agent: AGENT_IMAGE, npc: NPC_IMAGE });

/**
 * The name an agent's tokens go by: its code name, or its name when it has none.
 * @param {string} name The actor's name.
 * @param {string} [codeName] Its system.details.codeName.
 * @returns {string}
 */
function agentTokenName(name, codeName) {
	return codeName?.trim() || name;
}

/** A new token's two bars, by actor type (M154). */
const DEFAULT_BARS = Object.freeze({ agent: ["vitality", "wounds"], npc: ["health", "wounds"] });

/**
 * The system's actors. Agents start with the spy and NPCs with a blank face rather than the
 * mystery man: core asks for the default artwork when an actor is made without a picture,
 * for its prototype token, and for the file picker's reset. Create Actor offers Game Control
 * only as offersGmToolkit says. And switching on hidden or fixated from the token HUD asks
 * whom it's about.
 */
export class SpycraftActor extends foundry.documents.Actor {
	/**
	 * A core icon Foundry 13 hasn't got, as its picture or its token's, is read as one both cores have (F-004).
	 * @override
	 */
	static migrateData(source) {
		iconsOnBothCores(source);
		return super.migrateData(source);
	}

	/**
	 * Its miniature gear pick and Proteus Mechanisms, mapped once each preparation before its items derive, so each item
	 * looks itself up rather than searching the rest (module/data-models/gear.js).
	 * @override
	 */
	prepareEmbeddedDocuments() {
		({ miniatures: this.miniatures, proteus: this.proteusMechanisms } = namingMechanisms(this.items));
		super.prepareEmbeddedDocuments();
	}

	/** @override */
	async toggleStatusEffect(statusId, options = {}) {
		const on = options.active ?? !this.statuses.has(statusId);
		// The rounds typed in the token HUD for this click (M155), taken now whether or not the toggle goes through.
		const rounds = on ? takeHudRounds(this, statusId) : null;
		if (!on || !FOCUSED_STATUSES.includes(statusId) || this.statuses.has(statusId)) {
			const toggle = () => super.toggleStatusEffect(statusId, options);
			return rounds && !this.statuses.has(statusId) ? toggledForRounds(this, statusId, rounds, toggle) : toggle();
		}
		const flags = await askStatusFocus(this, statusId);
		if (flags === undefined) return false;
		const [added] = await addStatuses(this, [statusId], { ...(flags ? { flags } : {}), ...(rounds ? { rounds } : {}) });
		return Boolean(added);
	}

	/**
	 * The sidebar's Create Actor opens the system's own window (module/apps/create-actor.js): what to make, then that
	 * row's flow. A call that names its types, a compendium, a parent, a type or any data but a folder and a name keeps
	 * core's form, in the system's dialog look, so nothing passed in is lost. DialogV2 adds `classes` to its own, so the
	 * window keeps "dialog".
	 * @override
	 */
	static async createDialog(data = {}, createOptions = {}, { types, classes = [], ...options } = {}) {
		const onlyWhere = Object.keys(data ?? {}).every((key) => key === "folder" || key === "name");
		if (!types && !createOptions.pack && !createOptions.parent && onlyWhere) {
			const { openCreateActor } = await import("../apps/create-actor.js");
			return openCreateActor({ folder: data.folder ?? null, name: data.name ?? "" });
		}
		if (!offersGmToolkit()) types = (types ?? this.TYPES).filter((type) => type !== GM_TOOLKIT_TYPE);
		return super.createDialog(data, createOptions, { types, classes: dialogClasses(null, ...classes), ...options });
	}

	/**
	 * Core's "Are you sure?" before deleting, from the sidebar or a sheet, in the system's dialog look.
	 * @override
	 */
	async deleteDialog({ classes = [], ...options } = {}, operation = {}) {
		return super.deleteDialog({ classes: dialogClasses(null, ...classes), ...options }, operation);
	}

	/** @override */
	static getDefaultArtwork(actorData) {
		const artwork = super.getDefaultArtwork(actorData);
		const img = DEFAULT_IMAGES[actorData?.type];
		if (!img) return artwork;
		return { ...artwork, img, texture: { ...artwork.texture, src: img } };
	}

	/**
	 * A new actor's tokens show its name on hover unless the data chose otherwise. Core's Token
	 * Defaults setting still wins, since core lays it over the prototype token whenever it loads.
	 * @override
	 */
	async _preCreate(data, options, user) {
		if ((await super._preCreate(data, options, user)) === false) return false;
		if (data.prototypeToken?.displayName === undefined) {
			this.prototypeToken.updateSource({ displayName: CONST.TOKEN_DISPLAY_MODES.HOVER });
		}
		// An agent's tokens show its vitality and wounds to its owners, and an NPC's its health and wounds to the GC
		// (M154); players see an NPC's as the npcHealth setting allows (module/actions/crowd.js).
		// A new Faction agent takes the campaign setup's Organization, and any agent its campaign, where blank.
		if (this.type === "agent") this.updateSource(agentSetupUpdate(this._source.system));
		// An agent's tokens go by its code name, unless the data named them something other than the agent.
		if (this.type === "agent") {
			const given = data.prototypeToken?.name;
			if (!given || given === this.name) this.prototypeToken.updateSource({ name: agentTokenName(this.name, this.system.details?.codeName) });
		}
		const bars = DEFAULT_BARS[this.type];
		if (bars && data.prototypeToken?.displayBars === undefined) {
			this.prototypeToken.updateSource({
				displayBars: CONST.TOKEN_DISPLAY_MODES.OWNER, "bar1.attribute": bars[0], "bar2.attribute": bars[1]
			});
		}
	}

	/**
	 * Renaming an agent or changing its code name renames its prototype token, when that still went by the old
	 * name, code name or the agent's name. A token given a name of its own keeps it.
	 * @override
	 */
	async _preUpdate(changed, options, user) {
		if ((await super._preUpdate(changed, options, user)) === false) return false;
		if (this.type !== "agent" || this.isToken || foundry.utils.hasProperty(changed, "prototypeToken.name")) return;
		const codePath = "system.details.codeName";
		if (!("name" in changed) && !foundry.utils.hasProperty(changed, codePath)) return;
		const before = agentTokenName(this.name, this.system.details?.codeName);
		const after = agentTokenName(changed.name ?? this.name, foundry.utils.getProperty(changed, codePath) ?? this.system.details?.codeName);
		if (after === before) return;
		const current = this.prototypeToken.name;
		if (current && current !== before && current !== this.name) return;
		foundry.utils.setProperty(changed, "prototypeToken.name", after);
		// Keyed by the agent: a batch update hands every document the same options.
		options.spycraftTokenRename ??= {};
		options.spycraftTokenRename[this.id] = { from: [before, this.name], to: after };
	}

	/**
	 * Its tokens already on scenes that went by the old name follow the prototype token, renamed by whoever made the
	 * change, where they may.
	 * @override
	 */
	_onUpdate(changed, options, userId) {
		super._onUpdate(changed, options, userId);
		const rename = options.spycraftTokenRename?.[this.id];
		if (!rename || userId !== game.user.id || this.isToken) return;
		const byScene = new Map();
		for (const token of this.getDependentTokens()) {
			// Only tokens placed on their scene: a token drawn up but never made (getTokenDocument) counts too.
			if (!token.id || token.parent?.tokens.get(token.id) !== token) continue;
			if (!rename.from.includes(token.name) || !token.isOwner) continue;
			const updates = byScene.get(token.parent) ?? [];
			updates.push({ _id: token.id, name: rename.to });
			byScene.set(token.parent, updates);
		}
		for (const [scene, updates] of byScene) scene.updateEmbeddedDocuments("Token", updates);
	}
}

/** Called during init. */
export function registerActor() {
	CONFIG.Actor.documentClass = SpycraftActor;
}

/**
 * Tokens keep the way they face when moved: core turns a dragged token to face its path unless
 * Automatic Token Rotation is off, and that's on by default. A world where the GC saved the
 * setting keeps their choice. Called at setup, after core registers its settings.
 */
export function defaultTokenRotation() {
	const setting = game.settings.settings.get("core.tokenAutoRotate");
	if (!setting) return;
	setting.default = false;
	if (setting.type instanceof foundry.data.fields.DataField) setting.type.initial = false;
}
