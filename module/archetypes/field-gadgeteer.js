/** A resourceful problem-solver who builds a way out of anything from what's lying around. Scientist, then Inventor from Career Level 6. */
export default Object.freeze({
	key: "fieldGadgeteer",
	icon: "fa-solid fa-screwdriver-wrench",
	// 36 points (Table 1.1, p17); Clever makes them Int 18 and Con 10. Level 4 raises Wis to 14.
	attributes: { str: 10, dex: 14, con: 12, int: 16, wis: 13, cha: 10 },
	talent: "Clever",
	specialty: "Tradesman",
	classes: ["Scientist", "Scientist", "Scientist", "Scientist", "Scientist", "Inventor", "Inventor", "Inventor", "Inventor", "Inventor"],
	raises: ["wis", "int"],
	// Ph.D. names a Scientist class skill (p44); Improvisation makes Common Items from what's at hand (p44).
	abilityPicks: { "Ph.D.": ["mechanics"], "Research Project": ["improvisation"] },
	skills: ["mechanics", "science", "electronics", "medicine", "notice", "search", "analysis", "computers", "drive", "resolve", "security",
		"cultures"],
	focuses: {
		cultures: ["Northern America", "Central America", "Eastern Asia"],
		drive: ["Standard Ground Vehicles", "Personal Watercraft"],
		profession: ["Field agent", "Bomb disposal technician"],
		science: ["Chemistry", "Engineering", "Fabrication", "Mathematics"]
	},
	proficiencies: ["unarmed", "hurled", "blunt", "edged"],
	// Pack Rat for the Tradesman's Gear feat, so every kit fits (p199); Speed Demon and Scholar for Intense Study (p44).
	feats: ["Pack Rat", "Techie", "Speed Demon", "Clean and Polished", "Scholar", "Lightning Reflexes", "Mother Hen", "Home Sweet Home", "Tool Shed",
		"Attention to Detail"],
	interests: ["iceHockey", "tinkering", "puzzlesRiddles"],
	subplots: [],
	contacts: ["oldSchool", "grandfatherTaught", "foundationDirector"],
	wealth: { lifestyle: 2, possessions: 3, spendingCash: 1 },
	possessions: ["Mechanics Kit", "Chemistry Kit", "Electronics Kit", "Climbing Kit", "First Aid Kit", "Construction Kit", "Demolitions Kit"],
	vehicles: ["Jeep", "Pickup truck, light", "Car, classic"],
	commonItems: ["Swiss army knife", "Duct tape", "Paper clips", "Chewing gum", "Matches", "Flashlight", "Rope", "Rubber bands", "Pocket mirror",
		"Wristwatch", "Wallet", "Keys", "Notebook", "Pliers", "Electrical tape", "Spare batteries"],
	// The Scientist's E pick before its G picks, which take kits (p220–221).
	missionKit: ["Radio, tactical or headset", "Lockpicking Kit", "Grapple gun, standard", "Forensics Kit", "Goggles"]
});
