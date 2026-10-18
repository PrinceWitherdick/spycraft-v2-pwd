/** A loner hacker who lives in other people's computers and settles scores. Hacker throughout. */
export default Object.freeze({
	key: "digitalGhost",
	icon: "fa-solid fa-laptop-code",
	// 36 points (Table 1.1, p17); Brainy makes them Int 18 and Str 6.
	attributes: { str: 8, dex: 14, con: 13, int: 16, wis: 13, cha: 10 },
	talent: "Brainy",
	specialty: "Geek",
	classes: ["Hacker", "Hacker", "Hacker", "Hacker", "Hacker", "Hacker", "Hacker", "Hacker", "Hacker", "Hacker"],
	raises: ["int", "dex"],
	skills: ["computers", "electronics", "investigation", "security", "notice", "falsify", "sneak", "streetwise", "drive", "science",
		"bureaucracy", "resolve", "sleightOfHand", "cultures"],
	focuses: {
		cultures: ["Western Europe", "Northern America", "Eastern Europe"],
		drive: ["Personal Ground Vehicles", "Standard Ground Vehicles"],
		profession: ["Freelance researcher", "Security consultant"],
		science: ["Programming", "Mathematics", "Engineering"]
	},
	proficiencies: ["unarmed", "handgun", "blunt", "edged"],
	feats: ["Cryptographer", "Hold Out", "Combat Instincts", "Living Cipher", "Attention to Detail", "Photographic Memory", "Lightning Reflexes",
		"Electronic Warrior", "Extra Gear", "Bug Basics", "Depth of Study", "Breaking Points"],
	interests: ["Chess", "Motorcycles", "Mathematics puzzles"],
	subplots: [{ kind: "personalMission", name: "Unfinished business", details: "Someone powerful wronged you years ago. You keep a file on them." }],
	contacts: ["Hacker collective in another country", "Lawyer who owes you", "Former boss who trusts you"],
	wealth: { lifestyle: 1, possessions: 3, spendingCash: 2 },
	possessions: ["Computer, laptop", "Electronics Kit", "Computer software", "Computer, desktop", "Bug, video (×4)", "Lockpicking Kit", "Knife, switchblade"],
	vehicles: ["Motorcycle, racing", "Motorcycle, classic", "Moped"],
	commonItems: ["Leather jacket", "Black hoodie", "Energy drinks", "Cigarettes", "Headphones", "Cell phone", "USB drives", "Backpack",
		"Notebook", "Keys", "Wallet", "Lighter"],
	missionKit: ["Computer, laptop", "Software, Probe", "Software, Virus", "Tap, wireless", "Bug, video (×4)", "Cellular interceptor", "Computer software"]
});
