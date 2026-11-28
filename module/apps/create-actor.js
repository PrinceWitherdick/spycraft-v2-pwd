import { gmToolkits, openGmToolkit } from "../actions/gm-toolkit.js";
import { spycraftDialog } from "../dialogs.js";
import { t } from "../i18n.js";
import { organizationPresetNames } from "../rules/campaign-setup.js";
import { actorOptions } from "../rules/create-actor.js";
import { packId, templatePath } from "../system-id.js";

/**
 * The system's own Create Actor window, after stonetop-pwd's (module/dialogs/create-actor-dialog.js there): what to
 * make, then the flow on that row. The rows are module/rules/create-actor.js; each flow is in FLOWS below, one table,
 * so a new row is one entry in each. A player goes straight to the builder.
 */

/** @param {object} context @returns {Promise<string>} The window's form. */
const content = (context) => foundry.applications.handlebars.renderTemplate(templatePath("dialogs/create-actor.hbs"), context);

/**
 * Ask which row, as a radio list. Resolves to the row's id, or null when dismissed.
 * @param {{title: string, legend: string, showLegend?: boolean, options: {id: string, icon: string, label: string, hint?: string}[]}} ask
 *   `showLegend`: the question is also shown above the rows, not only read out.
 * @returns {Promise<string|null>}
 */
async function pick({ title, legend, showLegend = false, options }) {
	if (!options.length) return null;
	const form = await spycraftDialog.input({
		window: { title, icon: "fa-solid fa-user-plus" },
		classes: ["spycraft-create-actor-dialog"],
		position: { width: 460 },
		content: await content({ options, legend, showLegend }),
		ok: { label: t("spycraft.createActor.continue"), icon: "fa-solid fa-arrow-right" },
		rejectClose: false
	});
	return form?.option ?? null;
}

/**
 * Ask the new actor's name.
 * @returns {Promise<string|null>} The name typed, the default when it's left blank, or null when dismissed.
 */
async function askName({ type, name, suggestions = [] }) {
	const label = t(`TYPES.Actor.${type}`);
	const fallback = Actor.implementation.defaultName({ type });
	const form = await spycraftDialog.input({
		window: { title: t("spycraft.createActor.nameTitle", { type: label }), icon: "fa-solid fa-user-plus" },
		classes: ["spycraft-create-actor-dialog"],
		position: { width: 400 },
		content: await content({ nameLabel: t("spycraft.createActor.name"), name, placeholder: fallback, suggestions }),
		ok: { label: t("spycraft.createActor.create"), icon: "fa-solid fa-check" },
		rejectClose: false
	});
	if (!form) return null;
	return String(form.name ?? "").trim() || fallback;
}

/**
 * Make an actor and open its sheet. A refusal (permissions, a hook) says so and gives null.
 * @returns {Promise<Actor|null>}
 */
async function make(data) {
	try {
		const actor = await Actor.implementation.create(data);
		actor?.sheet?.render({ force: true });
		return actor ?? null;
	} catch (error) {
		console.error(error);
		ui.notifications.error(t("spycraft.createActor.failed"));
		return null;
	}
}

/** The builder for a user's agent not made yet: a GC picks whose it is, with "Mine" first. */
async function buildAgent() {
	const { AgentBuilder } = await import("./AgentBuilder.js");
	const players = game.user.isGM ? game.users.filter((user) => !user.isGM) : [];
	if (!players.length) return AgentBuilder.openNew(game.user);
	const id = await pick({
		title: t("spycraft.createActor.whoseTitle"),
		legend: t("spycraft.createActor.whose"),
		showLegend: true,
		options: [
			{ id: game.user.id, icon: "fa-solid fa-user-shield", label: t("spycraft.createActor.mine") },
			...players.map((user) => ({ id: user.id, icon: "fa-solid fa-user", label: user.name }))
		]
	});
	const user = id && game.users.get(id);
	return user ? AgentBuilder.openNew(user) : null;
}

/** Ask a name, then make that type in the folder. */
const named = (type, suggestions) => async ({ folder, name }) => {
	const chosen = await askName({ type, name, suggestions: suggestions?.() ?? [] });
	return chosen ? make({ type, name: chosen, folder }) : null;
};

/** Each row's flow, by id. */
const FLOWS = {
	agent: () => buildAgent(),
	agentBlank: ({ folder, name }) => make({ type: "agent", name: name || Actor.implementation.defaultName({ type: "agent" }), folder }),
	agentPremade: () => game.packs.get(packId("agents"))?.render(true),
	npc: named("npc"),
	vehicle: named("vehicle"),
	organization: named("organization", organizationPresetNames),
	gmToolkit: async () => (await openGmToolkit())?.document
};

/**
 * Open the Create Actor window, as the sidebar's button does.
 * @param {{folder?: string|null, name?: string}} [where] The folder the actor goes in, and a name already given.
 * @returns {Promise<Actor|null>} The actor the row made (or the toolkit it opened), as core's createDialog gives; null
 *   when dismissed, or when the row opened a window instead (the builder, the premade agents).
 */
export async function openCreateActor({ folder = null, name = "" } = {}) {
	const options = actorOptions({
		isGM: game.user.isGM,
		haveToolkit: gmToolkits().length > 0,
		canCreate: (type) => game.user.isGM || type === "agent"
	}).map((option) => ({ ...option, label: t(option.label), hint: t(option.hint) }));
	// A player makes an agent the one way they can.
	const id = game.user.isGM ? await pick({ title: t("spycraft.createActor.title"), legend: t("spycraft.createActor.title"), options }) : "agent";
	if (!id || !FLOWS[id]) return null;
	const made = await FLOWS[id]({ folder, name });
	return made instanceof Actor ? made : null;
}
