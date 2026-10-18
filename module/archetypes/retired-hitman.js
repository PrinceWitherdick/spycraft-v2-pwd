/** A legendary killer pulled back out of retirement, two pistols at a time. Soldier, then Triggerman from Career Level 6. */
export default Object.freeze({
	key: "retiredHitman",
	icon: "fa-solid fa-gun",
	// 36 points (Table 1.1, p17); Daring makes them Dex 17 and Int 10.
	attributes: { str: 12, dex: 15, con: 14, int: 12, wis: 13, cha: 11 },
	talent: "Daring",
	specialty: "Soldier of Fortune",
	classes: ["Soldier", "Soldier", "Soldier", "Soldier", "Soldier", "Triggerman", "Triggerman", "Triggerman", "Triggerman", "Triggerman"],
	raises: ["dex", "str"],
	abilityPicks: { "Fight On": ["feat", "feat", "feat"] },
	skills: ["athletics", "notice", "intimidate", "drive", "resolve", "tactics", "search", "streetwise", "acrobatics", "sleightOfHand", "investigation"],
	focuses: {
		cultures: ["Eastern Europe", "Northern America", "Western Europe"],
		drive: ["Standard Ground Vehicles", "Personal Ground Vehicles"],
		profession: ["Contract killer", "Mechanic"],
		science: ["Engineering"]
	},
	proficiencies: ["handgun", "unarmed", "rifle", "shotgun", "submachineGun", "edged", "tactical", "hurled", "blunt", "explosives"],
	feats: ["CQB Basics", "Combat Expertise", "Two-Weapon Basics", "Quick Draw", "Submission Basics", "Combat Instincts", "Snap Shot",
		"Marksmanship Basics", "Follow-Up Shot", "CQB Mastery", "Submission Moves", "Lightning Reflexes"],
	interests: ["Classic muscle cars", "Dogs", "Tailored suits"],
	subplots: [{ kind: "personalMission", name: "They shouldn't have touched the dog", details: "The last thing someone you loved left you was taken. Somebody pays." }],
	contacts: ["Hotel manager who keeps the rules", "Tailor who cuts for armor", "Old boss who owes you a favor"],
	wealth: { lifestyle: 2, possessions: 3, spendingCash: 1 },
	possessions: ["Glock 17, 9mm P", "Tuxedo liner", "H&K MP5K, 9mm P", "Glock 26, 9mm P", "First Aid Kit", "Knife, switchblade", "Lockpicking Kit"],
	vehicles: ["Car, muscle (classic)", "Car, muscle (modern)", "Motorcycle, racing"],
	commonItems: ["Black suit", "Gold coins", "Wristwatch", "Wedding ring", "Dog leash", "Leather gloves", "Cell phone", "Lighter", "Wallet",
		"Keys", "Spare magazine pouch", "Bandages"],
	missionKit: ["Glock 17, 9mm P", "Benelli M4 Super 90, 12 gauge (shot)", "Tuxedo liner", "Bag full of guns", "Lodging, 5-star hotel/mansion",
		"Car, muscle (modern)"]
});
