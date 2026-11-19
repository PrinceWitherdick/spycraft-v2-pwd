/** A double agent with a wig for every mission and a second life nobody at home suspects. Faceman, then Illuminatus from Career Level 6. */
export default Object.freeze({
	key: "deepCoverAgent",
	icon: "fa-solid fa-user-secret",
	// 36 points (Table 1.1, p17); Graceful makes them Dex 16 and Con 10, and the raises make Cha 18 by Level 8.
	attributes: { str: 12, dex: 14, con: 12, int: 12, wis: 10, cha: 16 },
	talent: "Graceful",
	specialty: "Operative",
	classes: ["Faceman", "Faceman", "Faceman", "Faceman", "Faceman", "Illuminatus", "Illuminatus", "Illuminatus", "Illuminatus", "Illuminatus"],
	raises: ["cha", "cha"],
	abilityPicks: { Masks: ["convincing"] },
	skills: ["blend", "bluff", "networking", "bureaucracy", "impress", "cultures", "falsify", "senseMotive", "notice", "manipulate", "search",
		"profession"],
	focuses: {
		cultures: ["Eastern Europe", "Western Europe", "Western Asia", "Eastern Asia", "South America"],
		drive: ["Standard Ground Vehicles", "Personal Ground Vehicles"],
		profession: ["Graduate student", "Bank auditor", "Translator", "Teacher", "Nurse", "Flight attendant"],
		science: ["Pharmacology", "Chemistry"]
	},
	proficiencies: ["handgun", "unarmed", "edged", "submachineGun", "blunt", "hurled", "rifle", "shotgun"],
	// Superior Documentation for the Illuminatus (p76); Traceless at Level 9, which the Illuminatus's Covert or Tradecraft feat may take.
	feats: ["Superior Documentation", "Kicking Basics", "Mingling Basics", "Faceless", "Traceless", "Polyglot", "Charmer", "Hold Out",
		"Concealed Carry", "Kicking Moves", "Combat Instincts"],
	interests: ["wigsCostumes", "literature", "languages"],
	subplots: [{ kind: "longTermMission", key: "insideEnemy" }],
	contacts: ["handlerReal", "bestFriend", "forgerBack"],
	wealth: { lifestyle: 2, possessions: 3, spendingCash: 1 },
	// Superior Documentation's Possession takes only a cover identity (p211).
	possessions: ["Cover identity", "Disguise Kit", "Walther P99/Smith & Wesson SW99, 9mm P", "Forgery Kit", "Lockpicking Kit", "Bug, audio (×4)",
		"Knife, switchblade"],
	vehicles: ["Car, sports coupe", "Car, compact", "Motorcycle, touring"],
	commonItems: ["Wig collection", "Makeup case", "Cocktail dress", "Heels", "Passport", "Cell phone", "Lipstick", "Hand mirror", "Sunglasses",
		"Wallet", "Keys", "Earrings"],
	// Charisma's picks at Level 1, then the Faceman's and Illuminatus's T and R (p220–221; Work group, p232).
	missionKit: ["Dossier", "Fiberscope", "Camera, still (consumer-grade)", "Work group", "Legal help, immunity", "Field glasses"]
});
