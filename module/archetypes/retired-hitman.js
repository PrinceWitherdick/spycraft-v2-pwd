/** A legendary killer pulled back out of retirement, two pistols at a time. Soldier, then Triggerman from Career Level 6. */
export default Object.freeze({
	key: "retiredHitman",
	icon: "fa-solid fa-gun",
	// 36 points (Table 1.1, p17); Daring makes them Dex 18 and Int 10, and the raises make Dex 20 by Level 8.
	attributes: { str: 12, dex: 16, con: 14, int: 12, wis: 12, cha: 10 },
	talent: "Daring",
	specialty: "Soldier of Fortune",
	classes: ["Soldier", "Soldier", "Soldier", "Soldier", "Soldier", "Triggerman", "Triggerman", "Triggerman", "Triggerman", "Triggerman"],
	raises: ["dex", "dex"],
	abilityPicks: { "Fight On": ["feat", "feat", "feat"] },
	skills: ["athletics", "notice", "intimidate", "drive", "resolve", "tactics", "search", "streetwise", "acrobatics", "sleightOfHand", "investigation"],
	focuses: {
		cultures: ["Eastern Europe", "Northern America", "Western Europe"],
		drive: ["Standard Ground Vehicles", "Personal Ground Vehicles"],
		profession: ["Contract killer", "Mechanic"],
		science: ["Engineering"]
	},
	proficiencies: ["handgun", "unarmed", "rifle", "shotgun", "submachineGun", "edged", "tactical", "hurled", "blunt", "explosives"],
	// Combat Expertise and Two-Weapon Basics by Level 3 for the Triggerman; CQB Mastery once BAB +6 allows it.
	feats: ["CQB Basics", "Combat Expertise", "Two-Weapon Basics", "Quick Draw", "Submission Basics", "Snap Shot", "CQB Mastery", "Follow-Up Shot",
		"Submission Moves", "Lightning Reflexes", "Combat Instincts"],
	interests: ["classicMuscle", "dogs", "tailoredSuits"],
	subplots: [{ kind: "personalMission", key: "theyShouldnt" }],
	contacts: ["hotelManager", "tailorCuts", "oldBoss"],
	wealth: { lifestyle: 2, possessions: 3, spendingCash: 1 },
	// The suit takes the Caliber II pick, and two Caliber I pistols the weapon boxes (Table 4.2, p219).
	possessions: ["Tuxedo liner", "SiG-Sauer P239, .40 S&W", "SiG-Sauer P229, 9mm P", "Glock 17, 9mm P", "H&K MP5K, 9mm P", "Knife, switchblade",
		"First Aid Kit"],
	vehicles: ["Car, muscle (classic)", "Car, muscle (modern)", "Motorcycle, racing"],
	commonItems: ["Black suit", "Gold coins", "Wristwatch", "Wedding ring", "Dog leash", "Leather gloves", "Cell phone", "Lighter", "Wallet",
		"Keys", "Spare magazine pouch", "Bandages", "Overcoat", "Sunglasses"],
	// The Soldier's W and S picks, and the Triggerman's R from Level 9 (p220–221).
	missionKit: ["Benelli M4 Super 90, 12 gauge (shot)", "Glock 17, 9mm P", "Kel-Tec P3AT, .380 ACP", "Bag full of guns",
		"Lodging, 4-star hotel/ranch house", "Lodging, 3-star hotel/loft", "Medical gear, stimulant shot (×3)"]
});
