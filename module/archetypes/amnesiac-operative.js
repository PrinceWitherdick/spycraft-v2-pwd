/** A trained killer with no memory of who trained them, who fights with whatever is at hand. Soldier, then Brawler from Career Level 6. */
export default Object.freeze({
	key: "amnesiacOperative",
	icon: "fa-solid fa-person-running",
	// 36 points (Table 1.1, p17); Mysterious changes no score. Level 4 raises Wis to 14.
	attributes: { str: 14, dex: 14, con: 14, int: 12, wis: 13, cha: 10 },
	talent: "Mysterious",
	specialty: "Special Ops",
	classes: ["Soldier", "Soldier", "Soldier", "Soldier", "Soldier", "Brawler", "Brawler", "Brawler", "Brawler", "Brawler"],
	raises: ["wis", "dex"],
	// Each Ploy option may be chosen once (p68).
	abilityPicks: { "Fight On": ["feat", "feat", "feat"], Ploy: ["stareDown", "beatDown"] },
	// Tactics 4 at Level 1 opens Ambush Basics for Special Ops' Covert feat.
	skills: ["athletics", "notice", "intimidate", "tactics", "drive", "resolve", "networking", "sneak", "blend", "search", "survival", "cultures"],
	focuses: {
		cultures: ["Western Europe", "Eastern Europe", "Northern America", "Northern Africa"],
		drive: ["Standard Ground Vehicles", "Personal Ground Vehicles"],
		profession: ["Sailor", "Bodyguard"],
		science: ["Mathematics", "Engineering"]
	},
	proficiencies: ["handgun", "unarmed", "edged", "blunt", "rifle", "submachineGun", "shotgun", "hurled", "tactical", "explosives"],
	feats: ["Ambush Basics", "Improvised Weapon Basics", "Brawling Basics", "Improvised Weapon Mastery", "Brawling Moves", "Two-Hit Combo",
		"Lightning Reflexes", "Combat Instincts", "Concealed Carry", "Quick Draw", "Snap Shot"],
	interests: ["languages", "sailing", "mapsTrain"],
	subplots: [{ kind: "amnesia", key: "whoAmI" }],
	contacts: ["strangerGave", "shopkeeperAsks", "formerHandler"],
	wealth: { lifestyle: 1, possessions: 3, spendingCash: 2 },
	// A Caliber I pistol as good as the P226 leaves the Caliber II pick to a better kit (Table 4.2, p219).
	possessions: ["SiG-Sauer P229, 9mm P", "Knife, survival (dagger)", "Lockpicking Kit", "Climbing Kit", "First Aid Kit", "Glock 26, 9mm P"],
	vehicles: ["Car, compact", "Motorcycle, touring", "Car, sub-compact"],
	commonItems: ["Go-bag", "Several passports", "Cash in four currencies", "Hooded jacket", "Cheap cell phone", "Pen", "Road map", "Wristwatch",
		"Water bottle", "Change of clothes", "Duct tape", "Lighter", "Keys", "Sunglasses", "Bandages", "Notebook"],
	// The Soldier's and Brawler's W and S picks (p220–221).
	missionKit: ["H&K MP5K, 9mm P", "Makarov PB, 9×18mm Makarov", "Tactical vest", "Corrections vest", "Medical gear, stimulant shot (×3)",
		"Grapple gun, standard"]
});
