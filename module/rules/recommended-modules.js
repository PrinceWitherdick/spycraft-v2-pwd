/**
 * The free modules the welcome card recommends (module/chat/welcome-card.js),
 * grouped by what they add to play. Pure data, no Foundry globals.
 *
 * Each module lists the package ids that count as it, so the free and the
 * Patreon JB2A both do. A feature works only when every one of its modules is on.
 */

export const RECOMMENDED_FEATURES = Object.freeze([
	{
		key: "dice",
		modules: [{ name: "Dice So Nice", ids: ["dice-so-nice"], url: "https://foundryvtt.com/packages/dice-so-nice" }]
	},
	{
		key: "animations",
		modules: [
			// Plays the animation for the weapon (module/actions/animations.js); the three below are what it needs.
			{ name: "Automated Animations", ids: ["autoanimations"], url: "https://foundryvtt.com/packages/autoanimations" },
			{ name: "Sequencer", ids: ["sequencer"], url: "https://foundryvtt.com/packages/sequencer" },
			{ name: "socketlib", ids: ["socketlib"], url: "https://foundryvtt.com/packages/socketlib" },
			{ name: "JB2A", ids: ["JB2A_DnD5e", "jb2a_patreon"], url: "https://foundryvtt.com/packages/JB2A_DnD5e" }
		]
	}
]);

/**
 * Which of a feature's modules are on.
 * @param {{key: string, modules: {name: string, ids: string[], url: string}[]}} feature
 * @param {(id: string) => boolean} isActive Whether a package id is on in the world.
 * @returns {{key: string, ready: boolean, missing: string[], modules: {name: string, url: string, on: boolean}[]}}
 */
export function featureStatus(feature, isActive) {
	const modules = feature.modules.map(({ name, ids, url }) => ({ name, url, on: ids.some(isActive) }));
	return {
		key: feature.key,
		ready: modules.every((module) => module.on),
		missing: modules.filter((module) => !module.on).map((module) => module.name),
		modules
	};
}
