/** A professor in a battered hat who chases relics across the world and gets out of trouble with a whip and a grin. Explorer, then Guide from Career Level 6. */
export default Object.freeze({
	key: "adventurerArchaeologist",
	icon: "fa-solid fa-hat-cowboy",
	// 36 points (Table 1.1, p17); Adaptable changes no score.
	attributes: { str: 13, dex: 14, con: 13, int: 13, wis: 13, cha: 12 },
	talent: "Adaptable",
	specialty: "Researcher",
	classes: ["Explorer", "Explorer", "Explorer", "Explorer", "Explorer", "Guide", "Guide", "Guide", "Guide", "Guide"],
	raises: ["str", "dex"],
	skills: ["cultures", "streetwise", "athletics", "survival", "search", "investigation", "notice", "science", "drive", "resolve", "blend", "security"],
	focuses: {
		cultures: ["Northern Africa", "South America", "Western Asia", "Southern Asia", "Eastern Asia"],
		drive: ["Standard Ground Vehicles", "Mounts and Animal-Drawn Vehicles", "Personal Aircraft"],
		profession: ["Archaeology professor", "Antiquities dealer"],
		science: ["Engineering", "Chemistry"]
	},
	proficiencies: ["exoticBlunt", "handgun", "unarmed", "edged", "rifle", "blunt"],
	feats: ["Depth of Study", "Safe House", "World Traveler", "Local Contacts", "Brawling Basics", "Polyglot", "Whip Basics", "Desert Training",
		"Jungle Training", "Lucky Break", "Combat Instincts", "Academic Contacts", "Brawling Moves", "Fortunate"],
	interests: ["Ancient languages", "Museum collections", "A deep dislike of snakes"],
	subplots: [{ kind: "nemesis", name: "The rival collector", details: "A charming relic hunter who sells finds to whoever pays most, and always arrives second." }],
	contacts: ["Excavator friend in Cairo", "Museum curator back home", "Bush pilot with a seaplane", "Old flame who runs a bar"],
	wealth: { lifestyle: 3, possessions: 2, spendingCash: 1 },
	possessions: ["Bullwhip", "Colt Single Action Army, .45 Long Colt", "Climbing Kit", "First Aid Kit", "Field glasses", "Appraisal Kit", "Machete"],
	vehicles: ["Jeep", "Motorcycle, classic", "Car, classic"],
	commonItems: ["Fedora", "Leather jacket", "Satchel", "Notebook", "Pencil", "Compass", "Canteen", "Matches", "Rope", "Flashlight",
		"Pocketknife", "Wristwatch", "Wallet"],
	missionKit: ["Bullwhip", "Colt Single Action Army, .45 Long Colt", "Climbing Kit", "Lodging, 2-star hotel/rectory", "Prop plane, single-engine",
		"Cover identity"]
});
