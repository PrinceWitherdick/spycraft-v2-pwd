/** A meticulous eavesdropper who can bug a room, trace a call and hear a whisper across a square. Snoop throughout. */
export default Object.freeze({
	key: "surveillanceExpert",
	icon: "fa-solid fa-headphones",
	// 36 points (Table 1.1, p17); Vigilant makes them Wis 16 and Cha 10, and the raises make Int 18 by Level 8.
	attributes: { str: 10, dex: 12, con: 12, int: 16, wis: 14, cha: 12 },
	talent: "Vigilant",
	specialty: "Investigator",
	classes: ["Snoop", "Snoop", "Snoop", "Snoop", "Snoop", "Snoop", "Snoop", "Snoop", "Snoop", "Snoop"],
	raises: ["int", "int"],
	// Each Spookshow option may be chosen once (p49).
	abilityPicks: { Spookshow: ["wiredForSound", "spyVsSpy"] },
	// Networking among the eleven Level 1 buys: a contact for every 4 ranks, and Research Contacts.
	skills: ["electronics", "notice", "search", "computers", "investigation", "analysis", "senseMotive", "networking", "blend", "science",
		"sleightOfHand", "bluff", "cultures"],
	focuses: {
		cultures: ["Northern America", "Western Europe", "Eastern Asia"],
		drive: ["Standard Ground Vehicles"],
		profession: ["Sound engineer", "Private investigator"],
		science: ["Engineering", "Programming", "Mathematics"]
	},
	proficiencies: ["handgun", "unarmed", "blunt"],
	// Observer at Level 3 (p200), the Snoop's Covert or Gear bonus feats on Mingling Basics and Faceless, Research Contacts at Level 9.
	feats: ["Bug Basics", "Observer", "Mingling Basics", "Night Training", "Faceless", "Research Contacts", "Attention to Detail", "Hold Out",
		"Lightning Reflexes", "Iron Will"],
	interests: ["jazzSaxophone", "audioEquipment", "quietRoutines"],
	subplots: [{ kind: "fear", key: "somethingOverheard" }],
	contacts: ["rivalSurveillance", "electronicsWholesaler", "formerClient"],
	wealth: { lifestyle: 1, possessions: 3, spendingCash: 2 },
	// The kit takes the Caliber II pick and the bugs Bug Basics' own (p210).
	possessions: ["Microphone, parabolic", "Electronics Kit", "Bug, audio (×4)", "Receiver, audio/video", "Tape recorder (consumer-grade)",
		"Bug sweeper, commercial", "Camera, video (consumer-grade)"],
	vehicles: ["Van, delivery", "Van, mini", "Car, compact"],
	commonItems: ["Transparent raincoat", "Headphones", "Spare batteries", "Soldering iron", "Notebook", "Pen", "Cell phone", "Wristwatch",
		"Wallet", "Keys", "Thermos", "Saxophone reed", "Binocular strap", "Camera bag", "Duct tape", "Flashlight"],
	// The Snoop's T and G picks, R from Level 4 and E from Level 8 (p220–221).
	missionKit: ["Tape recorder (commercial-grade)", "Camera, video (commercial-grade)", "Fiberscope", "Field glasses", "Camera, still (consumer-grade)",
		"Disguise Kit", "Lockpicking Kit", "Tap, physical", "Microphone, laser", "Tap, wireless", "Cellular interceptor", "Skill training"]
});
