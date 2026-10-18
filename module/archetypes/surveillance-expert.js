/** A meticulous eavesdropper who can bug a room, trace a call and hear a whisper across a square. Snoop throughout. */
export default Object.freeze({
	key: "surveillanceExpert",
	icon: "fa-solid fa-headphones",
	// 36 points (Table 1.1, p17); Vigilant makes them Wis 16 and Cha 10.
	attributes: { str: 10, dex: 12, con: 12, int: 16, wis: 14, cha: 12 },
	talent: "Vigilant",
	specialty: "Investigator",
	classes: ["Snoop", "Snoop", "Snoop", "Snoop", "Snoop", "Snoop", "Snoop", "Snoop", "Snoop", "Snoop"],
	raises: ["int", "wis"],
	skills: ["electronics", "notice", "search", "computers", "investigation", "analysis", "senseMotive", "blend", "science", "sleightOfHand",
		"bluff", "networking", "cultures"],
	focuses: {
		cultures: ["Northern America", "Western Europe", "Eastern Asia"],
		drive: ["Standard Ground Vehicles"],
		profession: ["Sound engineer", "Private investigator"],
		science: ["Engineering", "Programming", "Mathematics"]
	},
	proficiencies: ["handgun", "unarmed", "blunt"],
	feats: ["Bug Basics", "Attention to Detail", "Night Training", "Electronic Warrior", "Extra Gear", "Observer", "Faceless", "Mingling Basics",
		"Research Contacts", "Hold Out", "Lightning Reflexes", "Iron Will"],
	interests: ["Jazz saxophone", "Audio equipment", "Quiet routines"],
	subplots: [{ kind: "fear", name: "Something I overheard", details: "A recording you made may get someone killed, and you can't stop replaying it." }],
	contacts: ["Rival in the surveillance trade", "Electronics wholesaler", "Former client in a big firm"],
	wealth: { lifestyle: 1, possessions: 3, spendingCash: 2 },
	possessions: ["Microphone, parabolic", "Bug, audio (×4)", "Electronics Kit", "Tape recorder (commercial-grade)", "Receiver, audio/video",
		"Bug sweeper, commercial", "Camera, video (consumer-grade)"],
	vehicles: ["Van, delivery", "Van, mini", "Car, compact"],
	commonItems: ["Transparent raincoat", "Headphones", "Spare batteries", "Soldering iron", "Notebook", "Pen", "Cell phone", "Wristwatch",
		"Wallet", "Keys", "Thermos", "Saxophone reed"],
	missionKit: ["Microphone, laser", "Bug, audio (×4)", "Bug, video (×4)", "Tap, wireless", "Receiver, audio/video", "Cellular interceptor",
		"Van, delivery"]
});
