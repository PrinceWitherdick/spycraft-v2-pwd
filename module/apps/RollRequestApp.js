import { checkGroups, parseCheck } from "../actions/check.js";
import { activeAgents } from "../actions/action-dice.js";
import { sceneCharacters } from "../actions/scene.js";
import { postRequestCard } from "../chat/request-card.js";
import { SAVES } from "../config.js";
import { parseDc, saveTitle, warn } from "../i18n.js";
import { REQUEST_LIMITS, REQUEST_MODES, clampRequest } from "../rules/roll-requests.js";
import { SYSTEM_ID, templatePath } from "../system-id.js";
import { SingletonApp } from "./SingletonApp.js";

/**
 * The characters a check may be aimed at: each on the scene being viewed, once, by its actor's uuid (an unlinked
 * token's own actor), the GC's own target first chosen (F-075).
 * @returns {{options: {value: string, label: string}[], chosen: string}}
 */
function targetChoices() {
	const seen = new Map();
	for (const token of sceneCharacters()) if (!seen.has(token.actor.uuid)) seen.set(token.actor.uuid, token.name || token.actor.name);
	const options = [...seen].map(([value, label]) => ({ value, label })).sort((a, b) => a.label.localeCompare(b.label, game.i18n.lang));
	const targeted = game.user.targets.first()?.actor?.uuid ?? "";
	return { options, chosen: seen.has(targeted) ? targeted : "" };
}

/** The roll choice for a Knowledge check; saves are "save|<key>", and checks "skill|check|attribute". */
const KNOWLEDGE = "knowledge";

/**
 * What the GC last asked for, which the window opens on again this session (M217): the next roll is often the same check
 * for someone else. The threat, error and modifier go back to 0, as they were for that roll alone.
 */
let last = { roll: "", dc: "", hideDc: false, audience: "everyone", popup: true };

/**
 * What a roll choice asks for.
 * @param {string} value
 * @returns {{kind: "skill"|"save"|"knowledge", skill?: string, check?: string|null, attribute?: string, save?: string}|null}
 */
function parseRoll(value) {
	if (value === KNOWLEDGE) return { kind: "knowledge" };
	const [prefix, key] = String(value ?? "").split("|");
	if (prefix === "save") return key in SAVES ? { kind: "save", save: key } : null;
	const check = parseCheck(value);
	return check ? { kind: "skill", ...check } : null;
}

/**
 * The GC's window for asking agents for a roll: a check, save or Knowledge
 * check, with its DC, any threat and error range adjustments and a
 * discretionary modifier (p94). It posts a request card that each agent's
 * player rolls from (module/chat/request-card.js).
 */
export class RollRequestApp extends SingletonApp {
	static DEFAULT_OPTIONS = {
		id: `${SYSTEM_ID}-roll-request`,
		classes: ["spycraft", "spycraft-roll-request"],
		tag: "form",
		window: { title: "spycraft.rollRequest.appTitle", icon: "fa-solid fa-bullhorn", resizable: true },
		position: { width: 820, height: "auto" },
		// The handler closes the window itself, so a request it refuses isn't lost.
		form: { handler: RollRequestApp.#onSubmit, closeOnSubmit: false }
	};

	static PARTS = {
		main: { template: templatePath("apps/roll-request.hbs") }
	};

	/** Agents to tick when the window opens, by id; null for those whose players are logged in. */
	#preselect = null;

	/**
	 * Open the window, ticking some agents, or bring it forward with them ticked too. GC only: the macro that
	 * calls this sits in a compendium players can open.
	 * @param {object} [options]
	 * @param {Actor[]} [options.agents] Agents to ask; those whose players are logged in by default.
	 */
	static open({ agents } = {}) {
		if (!game.user.isGM) return warn("spycraft.rollRequest.gcOnly");
		const open = this.instance;
		if (open?.rendered) {
			// Drawing it again would lose what the GC has filled in, so tick the boxes in place.
			for (const actor of agents ?? []) {
				const box = open.element.querySelector(`[name="agents.${actor.id}.include"]`);
				if (box) box.checked = true;
			}
			if (open.minimized) open.maximize();
			open.bringToFront();
			return open;
		}
		const app = open ?? new this();
		app.#preselect = agents ? new Set(agents.map((actor) => actor.id)) : null;
		return app.render({ force: true });
	}

	/** @override */
	async _prepareContext(options) {
		const context = await super._prepareContext(options);
		const chosen = this.#preselect ?? new Set(activeAgents().map((actor) => actor.id));
		return Object.assign(context, {
			saveOptions: Object.keys(SAVES).map((key) => ({ value: `save|${key}`, label: saveTitle(key) })),
			knowledge: KNOWLEDGE,
			last,
			audienceOptions: { everyone: "spycraft.rollRequest.audienceEveryone", players: "spycraft.rollRequest.audiencePlayers" },
			checkGroups: checkGroups(),
			modeOptions: Object.fromEntries(REQUEST_MODES.map((mode) => [mode, mode ? `spycraft.check.modes.${mode}` : "spycraft.rollRequest.playersMode"])),
			limits: REQUEST_LIMITS,
			target: targetChoices(),
			agents: game.actors.filter((actor) => actor.type === "agent")
				.sort((a, b) => a.name.localeCompare(b.name, game.i18n.lang))
				.map((actor) => ({ id: actor.id, name: actor.name, img: actor.img, included: chosen.has(actor.id) }))
		});
	}

	/** @override */
	async _onRender(context, options) {
		await super._onRender(context, options);
		// Show only the fields the chosen roll uses.
		const roll = this.element.querySelector("[name=roll]");
		const apply = () => { this.element.dataset.kind = parseRoll(roll.value)?.kind ?? "skill"; };
		roll.addEventListener("change", apply);
		apply();
	}

	/**
	 * @this {RollRequestApp}
	 * @param {SubmitEvent} _event
	 * @param {HTMLFormElement} _form
	 * @param {FormDataExtended} formData
	 */
	static async #onSubmit(_event, _form, formData) {
		const data = foundry.utils.expandObject(formData.object);
		const roll = parseRoll(data.roll);
		if (!roll) return warn("spycraft.group.noCheck");
		const actors = Object.entries(data.agents ?? {}).filter(([, row]) => row.include)
			.map(([id]) => game.actors.get(id)).filter(Boolean);
		if (!actors.length) return warn("spycraft.group.noParticipants");
		const dc = parseDc(data.dc);
		// A check may be aimed at a character on the scene, so their rules apply, a mastermind's narrower threat range
		// among them (p450; F-075). A save is aimed at no one.
		const aimed = roll.kind !== "save" && data.target ? fromUuidSync(data.target) : null;
		const message = await postRequestCard({
			...roll,
			dc,
			hideDc: Boolean(data.hideDc) && dc != null,
			...clampRequest({ kind: roll.kind, threat: data.threat, error: data.error, modifier: data.modifier }),
			mode: roll.kind === "skill" && REQUEST_MODES.includes(data.mode) ? data.mode : "",
			participants: actors.map((actor) => ({ actor: actor.uuid, name: actor.name })),
			target: aimed ? { actor: aimed.uuid, name: aimed.token?.name ?? aimed.name } : null
		}, { whisper: data.audience === "players", popup: Boolean(data.popup) });
		if (!message) return;
		last = { roll: data.roll, dc: dc ?? "", hideDc: Boolean(data.hideDc), audience: data.audience, popup: Boolean(data.popup) };
		await this.close();
	}
}
