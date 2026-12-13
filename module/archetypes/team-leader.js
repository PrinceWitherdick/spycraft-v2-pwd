/** A cigar-chewing planner who loves it when a plan comes together, and keeps the team alive while it does. Pointman, then Tactician from Career Level 6. */
export default Object.freeze({
	key: "teamLeader",
	icon: "fa-solid fa-people-group",
	// 36 points (Table 1.1, p17); Cunning makes them Int 16 and Wis 12, and the raises make Cha 16 by Level 8.
	attributes: { str: 12, dex: 12, con: 12, int: 14, wis: 14, cha: 14 },
	talent: "Cunning",
	specialty: "Serviceman",
	classes: ["Pointman", "Pointman", "Pointman", "Pointman", "Pointman", "Tactician", "Tactician", "Tactician", "Tactician", "Tactician"],
	raises: ["cha", "cha"],
	// Versatility's class skills (p41): the con man's and the leader's.
	abilityPicks: { Versatility: ["bluff", "falsify", "senseMotive", "resolve", "search"] },
	skills: ["tactics", "notice", "drive", "profession", "bluff", "falsify", "senseMotive", "resolve", "cultures", "search", "science", "security",
		"streetwise"],
	focuses: {
		cultures: ["Central America", "Southern Asia", "Northern America"],
		drive: ["Standard Ground Vehicles", "Rotary-Wing Aircraft", "Heavy Ground Vehicles"],
		profession: ["Army officer", "Actor", "Makeup artist", "Pilot", "Con man", "Mechanic"],
		science: ["Engineering", "Chemistry"]
	},
	proficiencies: ["handgun", "rifle", "unarmed", "submachineGun", "shotgun", "explosives", "tactical", "hurled", "edged", "blunt"],
	// Surge of Speed and Tactical Advantage for the Tactician (p83), then the fire team.
	feats: ["Surge of Speed", "Tactical Advantage", "Fire-Team Basics", "Fire-Team Mastery", "Combat Instincts", "Ambush Basics", "Tac-Squad Basics",
		"Iron Will", "Tac-Squad Mastery", "Battle Hardened", "Lucky Break"],
	interests: ["fineCigars", "lowBudget", "disguises"],
	subplots: [{ kind: "wanted", key: "run" }],
	contacts: ["oldCommanding", "supplySergeant", "reporterBelieves"],
	wealth: { lifestyle: 2, possessions: 2, spendingCash: 2 },
	// The vest takes the Caliber II pick, and a Caliber I pistol hits as hard as the M1911A1 (Table 4.2, p219).
	possessions: ["Tactical vest", "SiG-Sauer P239, .40 S&W", "Disguise Kit", "Radio, tactical or headset", "First Aid Kit", "Field glasses",
		"Mechanics Kit"],
	vehicles: ["Van, delivery", "Jeep", "SUV, light"],
	commonItems: ["Cigars", "Lighter", "Leather gloves", "Aviator sunglasses", "Road maps", "Wristwatch", "Notebook", "Pen", "Wallet", "Keys",
		"Change of clothes", "Flashlight", "Compass", "Canteen", "Bandages", "Cell phone"],
	// The Pointman's R and S picks and Charisma's at Level 1, W from Level 4 (p220–221).
	missionKit: ["Colt M4, 5.56x45mm NATO", "Ruger Mini-14, 5.56×45mm NATO", "Bag full of guns", "Medical gear, liquid skin patch (×3)",
		"Demolitions Kit", "Cover identity", "Work group"]
});
