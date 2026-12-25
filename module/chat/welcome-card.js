import { t } from "../i18n.js";
import { isSeedingGM } from "../macros.js";
import { RECOMMENDED_FEATURES, featureStatus } from "../rules/recommended-modules.js";
import { SETTINGS, getSetting, setSetting } from "../settings.js";
import { SYSTEM_ID } from "../system-id.js";
import { currentRun, openTutorial } from "../actions/tutorial.js";
import { appendControls, postSystemCard, renderCard } from "./cards.js";

/**
 * The welcome card: whispered to the GCs the first time a world loads with
 * the system, it names the free modules that make play livelier and what each
 * adds. Which are on is read each time the card is drawn, so it's current
 * after the GC turns one on and reloads. Nothing needs them.
 */

/** Marks the card, so its render hook finds it. */
const FLAG = "welcome";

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
	return postSystemCard(FLAG, await renderCard("welcome-card", { system: game.system.title, features }));
}

/** Post the card once a world, from the active GC's client. A GC who deletes it keeps it deleted. */
async function welcomeOnce() {
	if (!isSeedingGM() || getSetting(SETTINGS.welcomePosted)) return;
	await postWelcome();
	await setSetting(SETTINGS.welcomePosted, true);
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
		{ action: "tutorial", label: t(`spycraft.tutorial.buttons.${currentRun() ? "resume" : "play"}`), icon: "fa-solid fa-graduation-cap" },
		{ action: "modules", label: t("spycraft.welcome.manage"), icon: "fa-solid fa-puzzle-piece" }
	], "welcomeAction", (button) => (button.dataset.welcomeAction === "tutorial" ? openTutorial() : manageModules()));
}

/** Called during init. */
export function registerWelcomeCard() {
	Hooks.on("renderChatMessageHTML", activateWelcome);
	Hooks.once("ready", () => welcomeOnce());
}
