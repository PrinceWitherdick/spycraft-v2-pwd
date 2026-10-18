/** A trained killer with no memory of who trained them, who fights with whatever is at hand. Soldier, then Brawler from Career Level 6. */
export default Object.freeze({
	key: "amnesiacOperative",
	icon: "fa-solid fa-person-running",
	// 36 points (Table 1.1, p17); Mysterious changes no score.
	attributes: { str: 14, dex: 14, con: 14, int: 12, wis: 13, cha: 10 },
	talent: "Mysterious",
	specialty: "Special Ops",
	classes: ["Soldier", "Soldier", "Soldier", "Soldier", "Soldier", "Brawler", "Brawler", "Brawler", "Brawler", "Brawler"],
	raises: ["dex", "str"],
	abilityPicks: { "Fight On": ["feat", "feat", "proficiencies"] },
	skills: ["athletics", "notice", "intimidate", "drive", "resolve", "search", "tactics", "survival", "sneak", "blend", "cultures"],
	focuses: {
		cultures: ["Western Europe", "Eastern Europe", "Northern America", "Northern Africa"],
		drive: ["Standard Ground Vehicles", "Personal Ground Vehicles"],
		profession: ["Sailor", "Bodyguard"],
		science: ["Mathematics", "Engineering"]
	},
	proficiencies: ["handgun", "unarmed", "edged", "blunt", "rifle", "submachineGun", "shotgun", "hurled", "tactical", "explosives"],
	feats: ["Improvised Weapon Basics", "Concealed Carry", "Brawling Basics", "Combat Instincts", "Lightning Reflexes", "Quick Draw",
		"Brawling Moves", "Improvised Weapon Mastery", "Snap Shot", "CQB Basics", "Combat Mobility", "Mobile Defense", "Two-Hit Combo"],
	interests: ["Languages", "Sailing", "Maps and train timetables"],
	subplots: [{ kind: "amnesia", name: "Who am I?", details: "Pulled from the sea with bullets in your back and a bank account number under your skin." }],
	contacts: ["Stranger who gave you a ride", "Shopkeeper who asks no questions", "Former handler who wants you gone"],
	wealth: { lifestyle: 1, possessions: 3, spendingCash: 2 },
	possessions: ["SiG-Sauer P226, 9mm P", "Knife, survival (dagger)", "Tactical vest", "Lockpicking Kit", "Climbing Kit", "First Aid Kit",
		"Glock 26, 9mm P"],
	vehicles: ["Car, compact", "Motorcycle, touring", "Car, sub-compact"],
	commonItems: ["Go-bag", "Several passports", "Cash in four currencies", "Hooded jacket", "Cheap cell phone", "Pen", "Road map", "Wristwatch",
		"Water bottle", "Change of clothes", "Duct tape", "Lighter", "Keys"],
	missionKit: ["H&K MP5K, 9mm P", "SiG-Sauer P226, 9mm P", "Tactical vest", "Cover identity", "Radio, tactical or headset", "Motorcycle, racing"]
});
