/** A double agent with a wig for every mission and a second life nobody at home suspects. Faceman, then Illuminatus from Career Level 6. */
export default Object.freeze({
	key: "deepCoverAgent",
	icon: "fa-solid fa-user-secret",
	// 36 points (Table 1.1, p17); Graceful makes them Dex 16 and Con 10.
	attributes: { str: 12, dex: 14, con: 12, int: 13, wis: 11, cha: 15 },
	talent: "Graceful",
	specialty: "Operative",
	classes: ["Faceman", "Faceman", "Faceman", "Faceman", "Faceman", "Illuminatus", "Illuminatus", "Illuminatus", "Illuminatus", "Illuminatus"],
	raises: ["cha", "dex"],
	skills: ["blend", "bluff", "networking", "bureaucracy", "impress", "cultures", "falsify", "senseMotive", "notice", "manipulate", "search",
		"profession"],
	focuses: {
		cultures: ["Eastern Europe", "Western Europe", "Western Asia", "Eastern Asia", "South America"],
		drive: ["Standard Ground Vehicles", "Personal Ground Vehicles"],
		profession: ["Graduate student", "Bank auditor", "Translator", "Teacher", "Nurse", "Flight attendant"],
		science: ["Pharmacology", "Chemistry"]
	},
	proficiencies: ["handgun", "unarmed", "edged", "submachineGun", "blunt", "hurled"],
	feats: ["Superior Documentation", "Kicking Basics", "Mingling Basics", "Faceless", "Charmer", "Polyglot", "Flawless Identity", "Hold Out",
		"Kicking Moves", "Traceless", "Combat Instincts", "Silver Tongue", "Gorgeous"],
	interests: ["wigsCostumes", "literature", "languages"],
	subplots: [{ kind: "longTermMission", key: "insideEnemy" }],
	contacts: ["handlerReal", "bestFriend", "forgerBack"],
	wealth: { lifestyle: 2, possessions: 3, spendingCash: 1 },
	possessions: ["Disguise Kit", "Forgery Kit", "Walther P99/Smith & Wesson SW99, 9mm P", "Lockpicking Kit", "Bug, audio (×4)", "Knife, switchblade",
		"Climbing Kit"],
	vehicles: ["Car, sports coupe", "Car, compact", "Motorcycle, touring"],
	commonItems: ["Wig collection", "Makeup case", "Cocktail dress", "Heels", "Passport", "Cell phone", "Lipstick", "Hand mirror", "Sunglasses",
		"Wallet", "Keys", "Earrings"],
	missionKit: ["Cover identity", "Disguise Kit", "Bug, audio (×4)", "Walther P99/Smith & Wesson SW99, 9mm P", "Invitation, regional gathering",
		"Fiberscope"]
});
