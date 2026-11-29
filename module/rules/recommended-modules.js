/**
 * The free modules the welcome card recommends (module/chat/welcome-card.js),
 * grouped by what they add to play. Pure data, no Foundry globals.
 *
 * Each module lists the package ids that count as it, so the free and the
 * Patreon JB2A both do. A feature works when every module it needs is on; an optional one adds to it (M161).
 */

export const RECOMMENDED_FEATURES = Object.freeze([
	{
		key: "dice",
		modules: [{ name: "Dice So Nice", ids: ["dice-so-nice"], url: "https://foundryvtt.com/packages/dice-so-nice" }]
	},
	{
		key: "animations",
		modules: [
			// Plays the attacks through its menus, where the GC can edit them (module/actions/animations.js); without it the
			// system plays them itself with Sequencer and a JB2A (M163), so it and socketlib, which it needs, add to the feature.
			{ name: "Automated Animations", ids: ["autoanimations"], url: "https://foundryvtt.com/packages/autoanimations", optional: true },
			{ name: "Sequencer", ids: ["sequencer"], url: "https://foundryvtt.com/packages/sequencer" },
			{ name: "socketlib", ids: ["socketlib"], url: "https://foundryvtt.com/packages/socketlib", optional: true },
			{ name: "JB2A", ids: ["JB2A_DnD5e", "jb2a_patreon"], url: "https://foundryvtt.com/packages/JB2A_DnD5e" }
		]
	}
]);

/**
 * Which of a feature's modules are on.
 * @param {{key: string, modules: {name: string, ids: string[], url: string, optional?: boolean}[]}} feature
 * @param {(id: string) => boolean} isActive Whether a package id is on in the world.
 * @returns {{key: string, ready: boolean, full: boolean, missing: string[], extras: string[],
 *   modules: {name: string, url: string, on: boolean, optional: boolean}[]}} `ready` when every module it needs is on,
 *   `full` when the optional ones are too; `missing` the needed ones off, `extras` the optional ones off.
 */
export function featureStatus(feature, isActive) {
	const modules = feature.modules.map(({ name, ids, url, optional = false }) => ({ name, url, on: ids.some(isActive), optional }));
	const off = (optional) => modules.filter((module) => !module.on && module.optional === optional).map((module) => module.name);
	const missing = off(false);
	const extras = off(true);
	return { key: feature.key, ready: !missing.length, full: !missing.length && !extras.length, missing, extras, modules };
}
