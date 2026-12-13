/** A professor in a battered hat who chases relics across the world and gets out of trouble with a whip and a grin. Explorer, then Guide from Career Level 6. */
export default Object.freeze({
	key: "adventurerArchaeologist",
	icon: "fa-solid fa-hat-cowboy",
	// 36 points (Table 1.1, p17); Adaptable changes no score. The raises make Dex 16 by Level 8.
	attributes: { str: 14, dex: 14, con: 14, int: 12, wis: 12, cha: 12 },
	talent: "Adaptable",
	specialty: "Researcher",
	classes: ["Explorer", "Explorer", "Explorer", "Explorer", "Explorer", "Guide", "Guide", "Guide", "Guide", "Guide"],
	raises: ["dex", "dex"],
	skills: ["cultures", "streetwise", "athletics", "survival", "search", "investigation", "notice", "science", "drive", "resolve", "blend", "security"],
	focuses: {
		cultures: ["Northern Africa", "South America", "Western Asia", "Southern Asia", "Eastern Asia"],
		drive: ["Standard Ground Vehicles", "Mounts and Animal-Drawn Vehicles", "Service Aircraft"],
		profession: ["Archaeology professor", "Antiquities dealer"],
		science: ["Engineering", "Chemistry"]
	},
	proficiencies: ["exoticBlunt", "handgun", "unarmed", "edged", "rifle", "blunt"],
	// The Researcher's Advanced Skill feat at Level 1, the only time Photographic Memory may be taken (p202); Safe House by Level 3 for the
	// Guide (p74), and Whip Basics at Level 6.
	feats: ["Photographic Memory", "World Traveler", "Safe House", "Whip Basics", "Brawling Basics", "Polyglot", "Desert Training", "Jungle Training",
		"Lucky Break", "Combat Instincts", "Fortunate", "Brawling Moves"],
	interests: ["ancientLanguages", "museumCollections", "deepDislike"],
	subplots: [{ kind: "nemesis", key: "rivalCollector" }],
	contacts: ["excavatorFriend", "museumCurator", "bushPilot", "oldFlame"],
	wealth: { lifestyle: 3, possessions: 2, spendingCash: 1 },
	// The whip takes the Caliber II pick, so the revolver is a Caliber I one (Table 4.2, p219).
	possessions: ["Bullwhip", "Colt Police Positive, .38 Special", "Climbing Kit", "First Aid Kit", "Field glasses", "Machete"],
	vehicles: ["Jeep", "Motorcycle, classic", "Car, classic"],
	commonItems: ["Fedora", "Leather jacket", "Satchel", "Notebook", "Pencil", "Compass", "Canteen", "Matches", "Rope", "Flashlight",
		"Pocketknife", "Wristwatch", "Wallet", "Magnifying glass"],
	// Charisma's pick at Level 1, the Explorer's S, and the Guide's T and V (p220–221).
	missionKit: ["Cover identity", "Medical gear, antivenin shot (×3)", "Lodging, 2-star hotel/rectory", "Prop plane, single-engine",
		"Grapple gun, standard"]
});
