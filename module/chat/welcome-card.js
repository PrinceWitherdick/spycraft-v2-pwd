import { t } from "../i18n.js";
import { isSeedingGM } from "../macros.js";
import { RECOMMENDED_FEATURES, featureStatus } from "../rules/recommended-modules.js";
import { SETTINGS, getSetting, setSetting } from "../settings.js";
import { SYSTEM_ID } from "../system-id.js";
import { openGmToolkit } from "../actions/gm-toolkit.js";
import { currentRun, openTutorial } from "../actions/tutorial.js";
import { openGuide } from "../apps/guide-pages.js";
import { appendControls, postSystemCard, renderCard } from "./cards.js";

/**
 * The welcome card: whispered to the GCs the first time a world loads with
 * the system, it says what to do first (M217), then names the free modules that
 * make play livelier and what each adds. Which are on is read each time the card is drawn, so it's current
 * after the GC turns one on and reloads. Nothing needs them.
 *
 * A player gets a card of their own the first time they log in: how to make an
 * agent, how to roll, and where the guides are (M217).
 */

/** Marks the card, so its render hook finds it. */
const FLAG = "welcome";

/** Marks a player's card. */
const PLAYER_FLAG = "playerWelcome";

/** User flag set once this player has been given their card. */
const PLAYER_WELCOMED_FLAG = "welcomed";

/** What a GC does first, in order (spycraft.welcome.steps). */
const STEPS = Object.freeze(["campaign", "book", "agents", "session", "learn"]);

/** @returns {boolean} Whether a package is on in this world. */
const moduleActive = (id) => Boolean(game.modules.get(id)?.active);

/** Foundry's Manage Modules window, as its Settings tab opens it. */
const manageModules = () => new foundry.applications.sidebar.apps.ModuleManagement().render({ force: true });

/**
 * Whisper the welcome card to every GC.
 * @returns {Promise<ChatMessage>}
 */
export async function postWelcome() {
	const features = RECOMMENDED_FEATURES.map((feature) => ({
		key: feature.key,
		name: t(`spycraft.welcome.features.${feature.key}.name`),
		text: t(`spycraft.welcome.features.${feature.key}.text`),
		modules: feature.modules
	}));
	return postSystemCard(FLAG, await renderCard("welcome-card", {
		system: game.system.title, features, steps: STEPS.map((step) => `spycraft.welcome.steps.${step}`)
	}));
}

/** Post the card once a world, from the active GC's client. A GC who deletes it keeps it deleted. */
async function welcomeOnce() {
	if (!isSeedingGM() || getSetting(SETTINGS.welcomePosted)) return;
	await postWelcome();
	await setSetting(SETTINGS.welcomePosted, true);
}

/** Whisper a player their own card, once, from their own client. */
async function welcomePlayer() {
	const user = game.user;
	if (user.isGM || user.getFlag(SYSTEM_ID, PLAYER_WELCOMED_FLAG)) return;
	const character = user.character;
	const lines = [
		character ? t("spycraft.welcome.player.hasAgent", { name: foundry.utils.escapeHTML(character.name) }) : t("spycraft.welcome.player.newAgent"),
		t("spycraft.welcome.player.roll"), t("spycraft.welcome.player.help")
	];
	await ChatMessage.implementation.create({
		speaker: { alias: game.system.title }, whisper: [user.id], flags: { [SYSTEM_ID]: { [PLAYER_FLAG]: true } },
		content: await renderCard("player-welcome", { lines })
	});
	await user.setFlag(SYSTEM_ID, PLAYER_WELCOMED_FLAG, true);
}

/**
 * Give a player's card its buttons: their agent, or the builder until they have one, and the guides.
 * @param {ChatMessage} message
 * @param {HTMLElement} html
 */
function activatePlayerWelcome(message, html) {
	if (!message.getFlag(SYSTEM_ID, PLAYER_FLAG) || game.user.isGM) return;
	const character = game.user.character;
	appendControls(html, [
		character ? { action: "sheet", label: t("spycraft.welcome.player.sheet"), icon: "fa-solid fa-id-card" }
			: { action: "agent", label: t("spycraft.builder.newAgent"), icon: "fa-solid fa-user-plus" },
		{ action: "guide", label: t("spycraft.welcome.player.guide"), icon: "fa-solid fa-book-open" },
		{ action: "glossary", label: t("spycraft.welcome.player.glossary"), icon: "fa-solid fa-spell-check" }
	], "welcomeAction", (button) => {
		switch (button.dataset.welcomeAction) {
			case "sheet": return game.user.character?.sheet.render({ force: true });
			case "agent": return game.system.api.openBuilder();
			case "glossary": return openGuide("glossary");
			default: return openGuide("start");
		}
	});
}

/**
 * Mark each feature working or not, and each of its modules on or off.
 * @param {HTMLElement} section A feature's block on the card.
 * @param {ReturnType<typeof featureStatus>} status
 */
function paintFeature(section, status) {
	const tag = section.querySelector("[data-welcome-ready]");
	if (tag) {
		tag.classList.toggle("spycraft-tag--on", status.ready);
		// Working with what it needs; an optional module still off is named for what it would add (M161).
		tag.textContent = !status.ready ? t("spycraft.welcome.needs", { modules: status.missing.join(", ") })
			: status.full ? t("spycraft.welcome.working") : t("spycraft.welcome.workingWithout", { modules: status.extras.join(", ") });
	}
	// Rows are found by name, so a card posted before the list changed still marks the right ones.
	section.querySelectorAll("[data-welcome-module]").forEach((row) => {
		const on = status.modules.find((module) => module.name === row.dataset.welcomeModule)?.on ?? false;
		row.classList.toggle("is-on", on);
		const icon = row.querySelector("i");
		if (icon) icon.className = `fa-solid ${on ? "fa-circle-check" : "fa-circle-xmark"}`;
		row.dataset.tooltip = t(on ? "spycraft.welcome.on" : "spycraft.welcome.off");
	});
}

/**
 * Draw what's on now, and give a GC the buttons to play the tutorial and to Manage Modules.
 * @param {ChatMessage} message
 * @param {HTMLElement} html
 */
function activateWelcome(message, html) {
	if (!message.getFlag(SYSTEM_ID, FLAG)) return;
	for (const feature of RECOMMENDED_FEATURES) {
		const section = html.querySelector(`[data-welcome-feature="${feature.key}"]`);
		if (section) paintFeature(section, featureStatus(feature, moduleActive));
	}
	if (!game.user.isGM) return;
	appendControls(html, [
		{ action: "campaign", label: t("spycraft.welcome.campaign"), icon: "fa-solid fa-flag" },
		{ action: "import", label: t("spycraft.welcome.import"), icon: "fa-solid fa-file-import" },
		{ action: "guide", label: t("spycraft.welcome.guide"), icon: "fa-solid fa-book-open" },
		{ action: "tutorial", label: t(`spycraft.tutorial.buttons.${currentRun() ? "resume" : "play"}`), icon: "fa-solid fa-graduation-cap" },
		{ action: "modules", label: t("spycraft.welcome.manage"), icon: "fa-solid fa-puzzle-piece" }
	], "welcomeAction", (button) => {
		switch (button.dataset.welcomeAction) {
			case "campaign": return openGmToolkit("campaign");
			case "import": return game.system.api.openBookImport();
			case "guide": return openGuide("start");
			case "tutorial": return openTutorial();
			default: return manageModules();
		}
	});
}

/** Called during init. */
export function registerWelcomeCard() {
	Hooks.on("renderChatMessageHTML", activateWelcome);
	Hooks.on("renderChatMessageHTML", activatePlayerWelcome);
	Hooks.once("ready", () => Promise.all([welcomeOnce(), welcomePlayer()]).catch((error) => console.error(error)));
}
