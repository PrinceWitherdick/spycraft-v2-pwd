/** A resourceful problem-solver who builds a way out of anything from what's lying around. Scientist, then Inventor from Career Level 6. */
export default Object.freeze({
	key: "fieldGadgeteer",
	icon: "fa-solid fa-screwdriver-wrench",
	// 36 points (Table 1.1, p17); Clever makes them Int 17 and Con 11.
	attributes: { str: 10, dex: 14, con: 13, int: 15, wis: 13, cha: 11 },
	talent: "Clever",
	specialty: "Tradesman",
	classes: ["Scientist", "Scientist", "Scientist", "Scientist", "Scientist", "Inventor", "Inventor", "Inventor", "Inventor", "Inventor"],
	raises: ["int", "wis"],
	skills: ["mechanics", "science", "electronics", "medicine", "notice", "search", "analysis", "computers", "drive", "resolve", "tactics",
		"cultures"],
	focuses: {
		cultures: ["Northern America", "Central America", "Eastern Asia"],
		drive: ["Standard Ground Vehicles", "Personal Watercraft"],
		profession: ["Field agent", "Bomb disposal technician"],
		science: ["Chemistry", "Engineering", "Fabrication", "Mathematics"]
	},
	proficiencies: ["unarmed", "hurled", "blunt", "edged"],
	feats: ["Techie", "Clean and Polished", "Duct Tape and Bubblegum", "Combat Instincts", "Pack Rat", "Mother Hen", "Home Sweet Home",
		"Personal Stash", "Lightning Reflexes", "Tool Shed", "Attention to Detail", "Lucky Break"],
	interests: ["Ice hockey", "Tinkering", "Puzzles and riddles"],
	subplots: [],
	contacts: ["Old school friend in the fire service", "Grandfather who taught you everything", "Foundation director who sends you on jobs"],
	wealth: { lifestyle: 2, possessions: 3, spendingCash: 1 },
	possessions: ["Mechanics Kit", "Chemistry Kit", "Electronics Kit", "Climbing Kit", "First Aid Kit", "Construction Kit", "Demolitions Kit"],
	vehicles: ["Jeep", "Pickup truck, light", "Car, classic"],
	commonItems: ["Swiss army knife", "Duct tape", "Paper clips", "Chewing gum", "Matches", "Flashlight", "Rope", "Rubber bands", "Pocket mirror",
		"Wristwatch", "Wallet", "Keys", "Notebook"],
	missionKit: ["Mechanics Kit", "Chemistry Kit", "Electronics Kit", "Grapple gun, standard", "Radio, tactical or headset", "Jeep"]
});
