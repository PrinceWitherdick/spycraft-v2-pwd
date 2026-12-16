/**
 * Core-version glue, no book page (F-004): Foundry's own icons the packs once used that Foundry 14 has and Foundry 13
 * hasn't, each with a core icon put in its place from the older set both cores share (picked from public lists of
 * core's icons; the boot batch's image check confirms each on either core). The packs and the parser's icon tables use
 * the replacements; SpycraftItem and SpycraftActor read an old path in a world's documents as its replacement, so a
 * picture already imported isn't broken on Foundry 13.
 */

/** Each v14-only core icon, and the icon both cores have that stands for it. */
export const V14_ONLY_ICONS = Object.freeze({
	"icons/environment/vehicles/car-automobile-classic.webp": "icons/commodities/tech/wheel.webp",
	"icons/environment/vehicles/plane.webp": "icons/svg/wing.svg",
	"icons/environment/vehicles/boat-fishing-masted.webp": "icons/skills/trades/profession-sailing-ship.webp",
	"icons/tools/tech/badge-communicator.webp": "icons/commodities/tech/antenna-powered-purple.webp",
	"icons/tools/tech/camera.webp": "icons/tools/navigation/spyglass-telescope-brass.webp",
	"icons/tools/tech/mouse-computer.webp": "icons/commodities/tech/cog-steel.webp",
	"icons/equipment/head/gas-mask.webp": "icons/equipment/head/goggles-leather-grey.webp",
	"icons/weapons/guns/gun-submachine-drum-magazine.webp": "icons/weapons/guns/gun-topbarrel.webp",
	"icons/weapons/guns/flamethrower-spray-fire-orange.webp": "icons/skills/ranged/cannon-barrel-firing-orange.webp",
	"icons/weapons/guns/machine-gun-drum.webp": "icons/containers/ammunition/bullets-belt.webp",
	"icons/weapons/guns/launcher-rocket-bazooka.webp": "icons/skills/ranged/cannon-barrel-gray.webp",
	"icons/weapons/guns/gun-barrel.webp": "icons/commodities/tech/pipe-metal.webp",
	"icons/weapons/ammunition/ammunition-grenade.webp": "icons/skills/ranged/bomb-grenade-thrown-gray.webp",
	"icons/weapons/ammunition/explosive-dynamite.webp": "icons/weapons/thrown/dynamite-red.webp",
	"icons/weapons/ammunition/explosive-mortar.webp": "icons/weapons/artillery/cannon-banded.webp",
	"icons/weapons/ammunition/ammunition-bullet.webp": "icons/weapons/ammunition/bullets-cartridge-shell-gray.webp",
	"icons/weapons/ammunition/explosive-shell-artillery.webp": "icons/weapons/ammunition/shot-round-lead.webp",
	"icons/weapons/ammunition/explosive-charge-timer.webp": "icons/commodities/tech/detonator-timer.webp",
	"icons/weapons/swords/machete.webp": "icons/weapons/swords/sword-machete-white.webp",
	"icons/weapons/artillery/missile.webp": "icons/weapons/thrown/rocket.webp",
	"icons/weapons/artillery/mount-weapon-cannon-steel.webp": "icons/weapons/artillery/cannon-simple.webp"
});

/**
 * A picture's path, with a v14-only core icon given as the one both cores have; anything else as it is.
 * @param {*} path
 * @returns {*}
 */
export const onBothCores = (path) => (typeof path === "string" && Object.hasOwn(V14_ONLY_ICONS, path) ? V14_ONLY_ICONS[path] : path);

/**
 * A document's source with its pictures on both cores: its own `img` and, for an actor, its prototype token's
 * texture. Changed in place, for a document class's migrateData.
 * @param {object} source
 * @returns {object}
 */
export function iconsOnBothCores(source) {
	if (!source || typeof source !== "object") return source;
	if (typeof source.img === "string") source.img = onBothCores(source.img);
	const texture = source.prototypeToken?.texture;
	if (texture && typeof texture.src === "string") texture.src = onBothCores(texture.src);
	return source;
}
