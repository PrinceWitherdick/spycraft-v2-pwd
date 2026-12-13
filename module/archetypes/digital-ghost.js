/** A loner hacker who lives in other people's computers and settles scores. Hacker throughout. */
export default Object.freeze({
	key: "digitalGhost",
	icon: "fa-solid fa-laptop-code",
	// 36 points (Table 1.1, p17); Brainy makes them Int 18 and Str 8, and the raises make Int 20 by Level 8.
	attributes: { str: 10, dex: 14, con: 12, int: 16, wis: 12, cha: 12 },
	talent: "Brainy",
	specialty: "Geek",
	classes: ["Hacker", "Hacker", "Hacker", "Hacker", "Hacker", "Hacker", "Hacker", "Hacker", "Hacker", "Hacker"],
	raises: ["int", "int"],
	// Each Mad Skillz option may be chosen once (p38).
	abilityPicks: { "Mad Skillz": ["intelligenceAnalysis", "iceMan"] },
	skills: ["computers", "electronics", "investigation", "security", "notice", "falsify", "sneak", "streetwise", "drive", "science",
		"bureaucracy", "resolve", "sleightOfHand", "cultures"],
	focuses: {
		cultures: ["Western Europe", "Northern America", "Eastern Europe"],
		drive: ["Personal Ground Vehicles", "Standard Ground Vehicles"],
		profession: ["Freelance researcher", "Security consultant"],
		science: ["Programming", "Mathematics", "Engineering"]
	},
	// The Hacker's two: the stun gun's and a pistol's.
	proficiencies: ["blunt", "handgun", "unarmed", "edged"],
	// The Hacker's bonus feats take Gear or Advanced Skill feats (p38): Attention to Detail, then Unfair Advantage, which Techie qualifies.
	feats: ["Cryptographer", "Living Cipher", "Attention to Detail", "Lightning Reflexes", "Unfair Advantage", "Bug Basics", "Hold Out",
		"Breaking Points"],
	interests: ["chess", "motorcycles", "mathematicsPuzzles"],
	subplots: [{ kind: "personalMission", key: "unfinishedBusiness" }],
	contacts: ["hackerCollective", "lawyerOwes", "formerBoss"],
	wealth: { lifestyle: 1, possessions: 3, spendingCash: 2 },
	possessions: ["Computer, laptop", "Electronics Kit", "Computer software", "Stun gun, melee", "Bug, video (×4)", "Lockpicking Kit"],
	vehicles: ["Motorcycle, racing", "Motorcycle, classic", "Moped"],
	commonItems: ["Leather jacket", "Black hoodie", "Energy drinks", "Cigarettes", "Headphones", "Cell phone", "USB drives", "Backpack",
		"Notebook", "Keys", "Wallet", "Lighter", "Sunglasses", "Spare batteries"],
	// The Hacker's E picks, R from Level 3 and G from Level 6 (p220–221); the software and taps wait for the Calibers that have them.
	missionKit: ["Software, Probe", "Software, Virus", "Cellular interceptor", "Tap, wireless", "Tap, physical", "Bug, video (×4)", "Voice modulator",
		"Skill training", "Lockpicking Kit"]
});
