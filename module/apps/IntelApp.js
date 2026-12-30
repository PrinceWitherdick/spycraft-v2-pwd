import {
	describeFact,
	forgetIntel,
	intelStore,
	knowerNames,
	manualNote,
	manualReveal,
	memberKinds,
	removeIntel,
	userKnowers
} from "../actions/intel.js";
import { missionEpoch } from "../actions/check-results.js";
import { restoreMemories } from "../actions/conflict-endings.js";
import { rollLateReturn } from "../actions/conflict-scenes.js";
import { openCoreCommands } from "../actions/core-commands.js";
import { confirm } from "../actions/check.js";
import { t } from "../i18n.js";
import { hackStartingLead } from "../rules/conflicts.js";
import { mayRestoreMemories } from "../rules/conflict-endings.js";
import { MISSION_EFFECTS, SECRET_EFFECTS, knowledgeOf, overlaps } from "../rules/intel.js";
import { INTEL_HOOK } from "../settings.js";
import { SYSTEM_ID, templatePath } from "../system-id.js";
import { SingletonApp } from "./SingletonApp.js";

/**
 * An effect that outlasts a conflict, in words (p375, p379).
 * @param {object} effect
 * @returns {string}
 */
function effectText(effect) {
	const labels = effect.labels ?? {};
	const data = { ...labels, by: labels.by ?? "", hours: effect.hours, dc: effect.dc, count: effect.count, targets: effect.targets, lead: effect.lead };
	if (effect.kind === "backDoor") data.start = hackStartingLead(null, effect.lead);
	// A Conspiracy the GC applied names those it turned (p379).
	if (effect.kind === "conspiracy" && labels.names) return t("spycraft.intel.effects.conspiracyTurned", data);
	// A manhunt's escaped Prey is out of reach only for the scene (p388; M159).
	if (effect.kind === "barred" && effect.scene != null) return t("spycraft.intel.effects.barredScene", data);
	return t(`spycraft.intel.effects.${effect.kind}`, data);
}

/**
 * What the agents have found out, as the Intel window shows it: every
 * organization's secrets they know (the GC sees everyone's, with who knows
 * them), the log of what was learned and when, and the effects that outlast
 * a conflict. Everyone may open it; a player reads only what their own
 * characters and their organization know. The GC reveals facts and writes
 * notes by hand from it, and clears what's no longer true.
 */
export class IntelApp extends SingletonApp {
	static DEFAULT_OPTIONS = {
		id: `${SYSTEM_ID}-intel`,
		classes: ["spycraft", "spycraft-intel"],
		tag: "section",
		window: { title: "spycraft.intel.appTitle", icon: "fa-solid fa-user-secret", resizable: true },
		position: { width: 620, height: 720 },
		actions: {
			reveal: IntelApp.#onReveal,
			addNote: IntelApp.#onAddNote,
			forget: IntelApp.#onForget,
			removeLog: IntelApp.#onRemoveLog,
			removeEffect: IntelApp.#onRemoveEffect,
			coreCommands: IntelApp.#onCoreCommands,
			lateReturn: IntelApp.#onLateReturn,
			restoreMemories: IntelApp.#onRestoreMemories,
			openOrganization: IntelApp.#onOpenOrganization,
			openSheet: IntelApp.#onOpenSheet
		}
	};

	static PARTS = {
		main: { template: templatePath("apps/intel.hbs"), scrollable: [""] }
	};

	/** @override */
	async _prepareContext(options) {
		const context = await super._prepareContext(options);
		const isGM = game.user.isGM;
		const knowers = userKnowers();
		const who = (list) => (isGM ? knowerNames(list) : "");
		const organizations = game.actors.filter((actor) => actor.type === "organization")
			.sort((a, b) => a.name.localeCompare(b.name, game.i18n.lang))
			.map((organization) => {
				const view = knowledgeOf(organization.system._source, memberKinds(organization), knowers);
				if (view.empty) return null;
				// What its Image leaves public record (p394; M143) shows a player only an organization they've met: one they
				// can see, or have learned something of.
				if (!isGM && !view.learned && !organization.visible) return null;
				const fact = (id, list, extra, open = false) => {
					const described = describeFact(organization, id, extra);
					return described ? { id, ...described, who: open ? "" : who(list), public: open } : null;
				};
				const facts = [
					...view.ratings.map((entry) => fact(entry.id, entry.knowers)),
					...view.goals.map((entry) => fact(entry.id, entry.knowers, undefined, entry.public)),
					view.history ? fact("history", view.history) : null,
					...view.sites.map((entry) => fact(entry.id, entry.knowers ?? entry.located, { located: entry.public || Boolean(entry.located) }, entry.public)),
					view.hq ? fact("hq", view.hq) : null,
					...view.characters.flatMap((entry) => ["codeName", "profile", "stats"].filter((kind) => entry[kind])
						.map((kind) => (entry[kind] === "public" ? fact(`${kind}-${entry.actor}`, null, undefined, true) : fact(`${kind}-${entry.actor}`, entry[kind]))))
				].filter(Boolean);
				return { uuid: organization.uuid, id: organization.id, name: organization.name, canOpen: organization.testUserPermission(game.user, "OBSERVER"), facts };
			})
			.filter(Boolean);
		const store = intelStore();
		const mine = (list) => !knowers || overlaps(list, knowers);
		const log = store.log.filter((entry) => mine(entry.knowers)).reverse().map((entry) => ({
			id: entry.id,
			title: entry.title,
			source: entry.source,
			organization: entry.organization?.name ?? "",
			when: new Date(entry.created).toLocaleString(game.i18n.lang),
			lines: entry.lines ?? [],
			text: entry.text ?? "",
			who: isGM ? (entry.who || knowerNames(entry.knowers)) : ""
		}));
		const mission = missionEpoch();
		const effects = store.effects.filter((effect) => (isGM || !SECRET_EFFECTS.includes(effect.kind)) && mine([...(effect.by ?? []), ...(effect.against ?? [])])).map((effect) => ({
			id: effect.id,
			text: effectText(effect),
			mission: MISSION_EFFECTS.includes(effect.kind),
			source: effect.source ?? "",
			// A hacker who holds a system may use its core commands at will (p376).
			commands: effect.kind === "control" && effect.computer && (isGM ? fromUuidSync(effect.computer) : mine(effect.by)) ? effect.computer : "",
			// An infiltrator back late from Free Time covers it with a Bluff check (p379).
			late: effect.kind === "freeTime" && (isGM || mine(effect.by)),
			// A Medicine/Therapy Complex Task may bring back altered memories, unless one failed this mission (p370).
			restore: isGM && effect.kind === "altered" && mayRestoreMemories(effect, mission),
			secret: SECRET_EFFECTS.includes(effect.kind)
		}));
		return Object.assign(context, {
			isGM,
			hint: t(isGM ? "spycraft.intel.gcHint" : "spycraft.intel.playerHint"),
			organizations,
			log,
			effects
		});
	}

	static async #onReveal() {
		await manualReveal();
	}

	static async #onAddNote() {
		await manualNote();
	}

	/**
	 * Ask before a row's × takes away what the team learned: nothing brings it back (M217).
	 * @param {HTMLElement|null} row
	 * @param {"forget"|"removeLog"|"removeEffect"} what
	 * @param {IntelApp} app
	 * @returns {Promise<boolean>}
	 */
	static #sure(row, what, app) {
		const text = row?.querySelector("[data-intel-name]")?.textContent.replace(/\s+/g, " ").trim() ?? "";
		return confirm(t(`spycraft.intel.sure.${what}`), t("spycraft.intel.sure.text", { text }), { app });
	}

	static async #onForget(_event, target) {
		const organization = await fromUuid(target.closest("[data-uuid]")?.dataset.uuid);
		const row = target.closest("[data-fact]");
		if (organization && game.user.isGM && await IntelApp.#sure(row, "forget", this)) await forgetIntel(organization, row?.dataset.fact);
	}

	static async #onRemoveLog(_event, target) {
		const row = target.closest("[data-id]");
		if (game.user.isGM && await IntelApp.#sure(row, "removeLog", this)) await removeIntel("log", row?.dataset.id);
	}

	/** The GC starts the Medicine/Therapy Complex Task that brings back a brainwashed character's memories (p370). */
	static async #onRestoreMemories(_event, target) {
		const effect = intelStore().effects.find((entry) => entry.id === target.closest("[data-id]")?.dataset.id);
		if (effect && game.user.isGM) await restoreMemories(effect);
	}

	/** An infiltrator back late from Free Time rolls the Bluff check that covers it (p379). */
	static async #onLateReturn(_event, target) {
		const effect = intelStore().effects.find((entry) => entry.id === target.closest("[data-id]")?.dataset.id);
		if (effect) await rollLateReturn(effect);
	}

	/** The core commands of a system the user's characters hold (p376), run by the first of them this user plays. */
	static async #onCoreCommands(_event, target) {
		const effect = intelStore().effects.find((entry) => entry.id === target.closest("[data-id]")?.dataset.id);
		if (!effect?.computer) return;
		const actor = (effect.by ?? []).map((uuid) => fromUuidSync(uuid)).find((doc) => doc?.documentName === "Actor" && doc.isOwner);
		await openCoreCommands(effect.computer, { grant: "control", actor: actor?.uuid ?? "" });
	}

	static async #onRemoveEffect(_event, target) {
		const row = target.closest("[data-id]");
		if (game.user.isGM && await IntelApp.#sure(row, "removeEffect", this)) await removeIntel("effects", row?.dataset.id);
	}

	/** A known stat block's NPC, whose sheet its knowers may open. */
	static async #onOpenSheet(_event, target) {
		const actor = await fromUuid(target.dataset.sheet);
		actor?.sheet?.render(true);
	}

	static async #onOpenOrganization(_event, target) {
		const organization = await fromUuid(target.closest("[data-uuid]")?.dataset.uuid);
		organization?.sheet?.render(true);
	}
}

/** Called during init: keep the window current. */
export function registerIntelApp() {
	Hooks.on(INTEL_HOOK, () => IntelApp.refresh());
}
