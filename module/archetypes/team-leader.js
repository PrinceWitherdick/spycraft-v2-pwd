/** A cigar-chewing planner who loves it when a plan comes together, and keeps the team alive while it does. Pointman, then Tactician from Career Level 6. */
export default Object.freeze({
	key: "teamLeader",
	icon: "fa-solid fa-people-group",
	// 36 points (Table 1.1, p17); Cunning makes them Int 16 and Wis 12.
	attributes: { str: 12, dex: 12, con: 12, int: 14, wis: 14, cha: 14 },
	talent: "Cunning",
	specialty: "Serviceman",
	classes: ["Pointman", "Pointman", "Pointman", "Pointman", "Pointman", "Tactician", "Tactician", "Tactician", "Tactician", "Tactician"],
	raises: ["cha", "int"],
	skills: ["tactics", "notice", "drive", "profession", "cultures", "science", "bluff", "senseMotive", "resolve", "search", "security", "streetwise"],
	focuses: {
		cultures: ["Central America", "Southern Asia", "Northern America"],
		drive: ["Standard Ground Vehicles", "Rotary-Wing Aircraft", "Heavy Ground Vehicles"],
		profession: ["Army officer", "Actor", "Makeup artist", "Pilot", "Con man", "Mechanic"],
		science: ["Engineering", "Chemistry"]
	},
	proficiencies: ["handgun", "rifle", "unarmed", "submachineGun", "shotgun", "explosives", "tactical", "hurled", "edged", "blunt"],
	feats: ["Surge of Speed", "Tactical Advantage", "Military Contacts", "Fire-Team Basics", "Combat Instincts", "Tac-Squad Basics", "Ambush Basics",
		"Iron Will", "Fire-Team Mastery", "Tac-Squad Mastery", "Battle Hardened", "Lucky Break"],
	interests: ["Fine cigars", "Low-budget monster films", "Disguises"],
	subplots: [{ kind: "wanted", name: "On the run", details: "Convicted of a crime the unit didn't commit, and still dodging the military police." }],
	contacts: ["Old commanding officer", "Supply sergeant with sticky fingers", "Reporter who believes you"],
	wealth: { lifestyle: 2, possessions: 2, spendingCash: 2 },
	possessions: ["Colt M1911A1, .45 ACP", "Disguise Kit", "Tactical vest", "Radio, tactical or headset", "First Aid Kit", "Field glasses",
		"Mechanics Kit"],
	vehicles: ["Van, delivery", "Jeep", "SUV, light"],
	commonItems: ["Cigars", "Lighter", "Leather gloves", "Aviator sunglasses", "Road maps", "Wristwatch", "Notebook", "Pen", "Wallet", "Keys",
		"Change of clothes", "Flashlight"],
	missionKit: ["Colt M4, 5.56x45mm NATO", "Radio, tactical or headset", "Tactical vest", "Disguise Kit", "Demolitions Kit", "Van, delivery",
		"Field glasses"]
});
